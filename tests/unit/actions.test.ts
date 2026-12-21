import type { InfiniteData } from '@tanstack/react-query';
import { BackendError, type MailBackend } from '../../src/app/data/backend';
import type { LabelChange, LabelId, ThreadPage, ThreadSummary } from '../../src/app/data/types';

const snacks: { message: string; onClick?: () => void }[] = [];
vi.mock('../../src/app/ui/Snackbar', () => ({
  snack: (message: string, options: { action?: { onClick: () => void } } = {}) => snacks.push({ message, onClick: options.action?.onClick }),
  snackProgress: (message: string) => {
    snacks.push({ message });
    return {
      id: 'progress',
      done: (text: string) => snacks.push({ message: text }),
      fail: (text: string, options: { action?: { onClick: () => void } } = {}) => snacks.push({ message: text, onClick: options.action?.onClick }),
      close: () => {},
    };
  },
  snackbarManager: { close: () => {} },
}));

const { mail, undoLast, deleteEveryPage } = await import('../../src/app/data/actions');
const { keys, listDrawn, queryClient, setBackend, withRecentChanges } = await import('../../src/app/data/client');

function summary(id: string, labelIds: LabelId[]): ThreadSummary {
  return {
    id,
    subject: id,
    snippet: '',
    labelIds,
    participants: [{ email: 'ana@example.com' }],
    messageCount: 1,
    draftCount: 0,
    lastDate: 1,
    hasAttachments: false,
    attachments: [],
  };
}

function fakeBackend() {
  const calls: { ids: string[]; change: LabelChange }[] = [];
  const b = {
    kind: 'demo',
    capabilities: {},
    modifyThreads: vi.fn(async (ids: string[], change: LabelChange) => {
      calls.push({ ids: [...ids], change });
    }),
  } as unknown as MailBackend;
  return { b, calls };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('mail actions undo', () => {
  beforeEach(() => {
    snacks.length = 0;
    queryClient.clear();
  });

  it('undoing mark as read makes only the threads that were unread unread again', async () => {
    const { b, calls } = fakeBackend();
    setBackend(b);
    const data: InfiniteData<ThreadPage> = { pages: [{ threads: [summary('a', ['INBOX', 'UNREAD']), summary('b', ['INBOX'])] }], pageParams: [undefined] };
    queryClient.setQueryData(keys.threads('in:all', { kind: 'folder', folder: 'all' }), data);

    await mail.markRead(['a', 'b'], true);
    calls.length = 0;
    undoLast();
    await flush();

    expect(calls).toEqual([{ ids: ['a'], change: { add: ['UNREAD'], remove: [] } }]);
  });

  it('undoing Move to Inbox from Trash puts it back in Trash only, not in Spam too', async () => {
    const { b, calls } = fakeBackend();
    setBackend(b);
    const data: InfiniteData<ThreadPage> = { pages: [{ threads: [summary('t', ['TRASH'])] }], pageParams: [undefined] };
    queryClient.setQueryData(keys.threads('in:trash', { kind: 'folder', folder: 'trash' }), data);

    await mail.moveToInbox(['t']);
    calls.length = 0;
    undoLast();
    await flush();

    expect(calls).toEqual([{ ids: ['t'], change: { add: ['TRASH'], remove: ['INBOX'] } }]);
  });

  it('undoing Mute brings the conversation back to the inbox, not just unmuted', async () => {
    const { b, calls } = fakeBackend();
    const muted: [string[], boolean][] = [];
    (b as { muteThreads?: unknown }).muteThreads = vi.fn(async (ids: string[], on: boolean) => void muted.push([[...ids], on]));
    setBackend(b);
    const data: InfiniteData<ThreadPage> = { pages: [{ threads: [summary('m', ['INBOX']), summary('n', [])] }], pageParams: [undefined] };
    queryClient.setQueryData(keys.threads('in:all', { kind: 'folder', folder: 'all' }), data);

    await mail.mute(['m', 'n']);
    undoLast();
    await flush();

    expect(muted).toEqual([
      [['m', 'n'], true],
      [['m', 'n'], false],
    ]);
    expect(calls).toEqual([{ ids: ['m'], change: { add: ['INBOX'] } }]);
  });

  it('undo from the snackbar cannot be run a second time with z', async () => {
    const { b, calls } = fakeBackend();
    setBackend(b);
    await mail.archive(['x']);
    calls.length = 0;
    snacks.find((s) => s.onClick)!.onClick!();
    await flush();
    undoLast();
    await flush();

    expect(calls).toHaveLength(1);
    expect(snacks.at(-1)?.message).toBe('Nothing to undo');
  });

  it('undo with z cannot be run a second time from the snackbar', async () => {
    const { b, calls } = fakeBackend();
    setBackend(b);
    await mail.archive(['x']);
    calls.length = 0;
    const undoButton = snacks.find((s) => s.onClick)!.onClick!;
    undoLast();
    await flush();
    undoButton();
    await flush();

    expect(calls).toHaveLength(1);
    expect(snacks.filter((s) => s.message === 'Action undone')).toHaveLength(1);
  });

  it('reads label counts again once the undo is written, not only before', async () => {
    let release!: () => void;
    const b = {
      kind: 'demo',
      capabilities: {},
      modifyThreads: vi.fn(async (_ids: string[], change: LabelChange) => (change.add?.includes('UNREAD') ? new Promise<void>((r) => (release = r)) : undefined)),
    } as unknown as MailBackend;
    setBackend(b);
    queryClient.setQueryData(keys.labels, [{ id: 'INBOX', name: 'Inbox', type: 'system', unreadCount: 1 }]);
    queryClient.setQueryData(keys.threads('in:inbox', { kind: 'folder', folder: 'inbox' }), {
      pages: [{ threads: [summary('r', ['INBOX', 'UNREAD'])] }],
      pageParams: [undefined],
    });
    await mail.markRead(['r'], true);
    undoLast();
    await flush();
    // Settle the invalidation restore() made, so the next one is visible.
    queryClient.setQueryData(keys.labels, [{ id: 'INBOX', name: 'Inbox', type: 'system', unreadCount: 0 }]);
    expect(queryClient.getQueryState(keys.labels)?.isInvalidated).toBe(false);
    release();
    await flush();
    expect(queryClient.getQueryState(keys.labels)?.isInvalidated).toBe(true);
  });

  it('after undo, a list Gmail answers with the old state still shows the thread back in the inbox', async () => {
    const { b } = fakeBackend();
    setBackend(b);
    const inbox = { kind: 'folder', folder: 'inbox' } as const;
    queryClient.setQueryData(keys.threads('in:inbox', inbox), { pages: [{ threads: [summary('u', ['INBOX'])] }], pageParams: [undefined] });
    await mail.archive(['u']);
    undoLast();
    await flush();
    // Gmail hasn't caught up with the undo yet: the thread still reads as archived.
    const stale = withRecentChanges({ threads: [summary('u', [])] }, inbox);
    expect(stale.threads.map((t) => [t.id, t.labelIds])).toEqual([['u', ['INBOX']]]);
  });

  it('undo puts a row that already folded away back in its place at once, before Gmail answers', async () => {
    const b = { kind: 'demo', capabilities: {}, modifyThreads: vi.fn(async (_ids: string[], change: LabelChange) => change.add?.includes('INBOX') ? new Promise<void>(() => {}) : undefined) } as unknown as MailBackend;
    setBackend(b);
    const inbox = { kind: 'folder', folder: 'inbox' } as const;
    const key = keys.threads('in:inbox', inbox);
    queryClient.setQueryData(key, { pages: [{ threads: ['p', 'u', 'q'].map((id) => summary(id, ['INBOX'])) }], pageParams: [undefined] });
    await mail.archive(['u']);
    listDrawn();
    await new Promise((r) => setTimeout(r, 600));
    const rows = () => queryClient.getQueryData<InfiniteData<ThreadPage>>(key)!.pages[0]!.threads.map((t) => t.id);
    expect(rows()).toEqual(['p', 'q']);
    undoLast();
    expect(rows()).toEqual(['p', 'u', 'q']);
  });

  it('undo goes to the backend the action went to, even after a switch', async () => {
    const first = fakeBackend();
    const second = fakeBackend();
    setBackend(first.b);
    await mail.archive(['x']);
    setBackend(second.b);
    undoLast();
    await flush();

    expect(second.calls).toHaveLength(0);
    expect(first.calls.at(-1)).toEqual({ ids: ['x'], change: { add: ['INBOX'], remove: [] } });
  });
});

describe('moving to Trash and deleting forever', () => {
  const inbox = { kind: 'folder', folder: 'inbox' } as const;
  const trash = { kind: 'folder', folder: 'trash' } as const;
  const list = (...threads: ThreadSummary[]): InfiniteData<ThreadPage> => ({ pages: [{ threads }], pageParams: [undefined] });

  beforeEach(() => {
    snacks.length = 0;
    queryClient.clear();
  });

  it('a Trash list loaded before the trash is refetched when next shown, so the conversation turns up there', async () => {
    const b = { kind: 'session', capabilities: {}, trashThreads: vi.fn(async () => {}), untrashThreads: vi.fn(async () => {}) } as unknown as MailBackend;
    setBackend(b);
    queryClient.setQueryData(keys.threads('in:inbox', inbox), list(summary('m', ['INBOX'])));
    queryClient.setQueryData(keys.threads('in:trash', trash), list(summary('old', ['TRASH'])));
    await mail.trash(['m']);
    expect(queryClient.getQueryState(keys.threads('in:trash', trash))?.isInvalidated).toBe(true);
    // Gmail still lists it in the inbox for a moment; it stays gone there.
    expect(withRecentChanges({ threads: [summary('m', ['INBOX'])] }, inbox).threads).toEqual([]);
  });

  it('in All inboxes, a trashed conversation stays out of a stale list under its qualified id', async () => {
    const b = { kind: 'merged', capabilities: {}, trashThreads: vi.fn(async () => {}), untrashThreads: vi.fn(async () => {}) } as unknown as MailBackend;
    setBackend(b);
    const id = 'k1~thread-f:1846473264892611537';
    queryClient.setQueryData(keys.threads('in:inbox', inbox), list(summary(id, ['INBOX'])));
    await mail.trash([id]);
    expect(b.trashThreads).toHaveBeenCalledWith([id]);
    expect(withRecentChanges({ threads: [summary(id, ['INBOX']), summary('k2~thread-f:7', ['INBOX'])] }, inbox).threads.map((t) => t.id)).toEqual(['k2~thread-f:7']);
  });

  it('a conversation deleted forever stays gone from a Trash list Gmail answers with the old state', async () => {
    const b = { kind: 'session', capabilities: { deleteForever: true }, deleteThreadsForever: vi.fn(async () => {}) } as unknown as MailBackend;
    setBackend(b);
    queryClient.setQueryData(keys.threads('in:trash', trash), list(summary('d', ['TRASH'])));
    await mail.deleteForever(['d']);
    expect(withRecentChanges({ threads: [summary('d', ['TRASH']), summary('k', ['TRASH'])] }, trash).threads.map((t) => t.id)).toEqual(['k']);
  });

  it('deletes forever only where the conversation\'s own account can, and hands the rest to classic Gmail', async () => {
    const b = {
      kind: 'session',
      capabilities: { deleteForever: false },
      capabilitiesOf: (id: string) => ({ deleteForever: id.startsWith('home~') }),
      deleteThreadsForever: vi.fn(async () => {}),
    } as unknown as MailBackend;
    setBackend(b);
    await mail.deleteForever(['home~a']);
    expect(b.deleteThreadsForever).toHaveBeenCalledWith(['home~a']);
    await mail.deleteForever(['home~a', 'other~b']);
    expect(b.deleteThreadsForever).toHaveBeenCalledTimes(1);
    expect(snacks.at(-1)?.message).toBe('Deleting forever only works in classic Gmail');
  });

  it('a delete forever that fails puts the conversation back in Trash', async () => {
    const b = {
      kind: 'session',
      capabilities: { deleteForever: true },
      deleteThreadsForever: vi.fn(async () => Promise.reject(new BackendError("Gmail's page didn't respond. Open classic Gmail to delete it.", 'unknown'))),
    } as unknown as MailBackend;
    setBackend(b);
    queryClient.setQueryData(keys.threads('in:trash', trash), list(summary('f', ['TRASH'])));
    await mail.deleteForever(['f']);
    const cached = queryClient.getQueryData<InfiniteData<ThreadPage>>(keys.threads('in:trash', trash));
    expect(cached?.pages[0]?.threads.map((t) => [t.id, t.labelIds])).toEqual([['f', ['TRASH']]]);
    expect(withRecentChanges({ threads: [summary('f', ['TRASH'])] }, trash).threads.map((t) => t.id)).toEqual(['f']);
  });
});

describe('mail action errors', () => {
  beforeEach(() => {
    snacks.length = 0;
    queryClient.clear();
  });

  it('a server that fails while the browser is online is not called being offline', async () => {
    const { b } = fakeBackend();
    vi.mocked(b.modifyThreads).mockRejectedValueOnce(new BackendError('Gmail had a server error (502). Try again.', 'network', true));
    setBackend(b);
    await mail.archive(['x']);
    expect(snacks.at(-1)?.message).toBe("Couldn't archive.");
    expect(snacks.at(-1)?.message).not.toMatch(/offline/);
  });

  it('Retry on a failed action runs it again', async () => {
    const { b } = fakeBackend();
    vi.mocked(b.modifyThreads).mockRejectedValueOnce(new BackendError('Gmail had a server error (502). Try again.', 'network', true));
    setBackend(b);
    await mail.archive(['x']);
    const failure = snacks.at(-1)!;
    expect(failure.onClick).toBeTypeOf('function');
    failure.onClick!();
    await flush();
    expect(b.modifyThreads).toHaveBeenCalledTimes(2);
    expect(vi.mocked(b.modifyThreads).mock.calls[1]).toEqual([['x'], { remove: ['INBOX'] }]);
    expect(snacks.at(-1)?.message).toBe('Conversation archived');
  });

  it('says offline when the browser is', async () => {
    const { b } = fakeBackend();
    vi.mocked(b.modifyThreads).mockRejectedValueOnce(new BackendError("Couldn't reach Gmail.", 'network', true));
    setBackend(b);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await mail.archive(['x']);
    expect(snacks.at(-1)?.message).toMatch(/offline/);
    vi.restoreAllMocks();
  });
});


describe('emptying Trash and Spam', () => {
  beforeEach(() => {
    snacks.length = 0;
    queryClient.clear();
  });

  const withEmpty = (emptyFolder: MailBackend['emptyFolder']) =>
    ({ kind: 'session', capabilities: { deleteForever: true }, emptyFolder, listThreads: vi.fn(), deleteThreadsForever: vi.fn() }) as unknown as MailBackend;

  it('shows progress, then how many conversations went', async () => {
    setBackend(withEmpty(vi.fn(async () => 1234)));
    await mail.emptyFolder('trash');
    expect(snacks.map((s) => s.message)).toEqual(['Emptying Trash…', `Trash emptied. ${(1234).toLocaleString()} conversations deleted forever`]);
  });

  it('passes on what the backend says is left, with a way to classic Gmail', async () => {
    const left = "Couldn't empty Trash: Gmail still lists 3 conversations there. Open classic Gmail to finish.";
    setBackend(withEmpty(vi.fn(async () => Promise.reject(new BackendError(left, 'unknown')))));
    await mail.emptyFolder('trash');
    expect(snacks.at(-1)?.message).toBe(left);
    expect(snacks.at(-1)?.onClick).toBeTypeOf('function');
  });

  it('never reports success on an unexplained failure', async () => {
    setBackend(withEmpty(vi.fn(async () => Promise.reject(new Error('boom')))));
    await mail.emptyFolder('spam');
    expect(snacks.map((s) => s.message)).toEqual(['Deleting all spam…', "Couldn't empty Spam. Open classic Gmail to finish."]);
  });

  it('without a folder-wide call, deletes every page, not just the loaded one', async () => {
    let trash = Array.from({ length: 250 }, (_, i) => summary(`t${i}`, ['TRASH']));
    const b = {
      listThreads: vi.fn(async ({ pageSize }: { pageSize: number }) => ({ threads: trash.slice(0, pageSize) })),
      deleteThreadsForever: vi.fn(async (ids: string[]) => {
        trash = trash.filter((t) => !ids.includes(t.id));
      }),
    } as unknown as MailBackend;
    expect(await deleteEveryPage(b, 'trash')).toBe(250);
    expect(trash).toEqual([]);
    expect(b.deleteThreadsForever).toHaveBeenCalledTimes(3);
    expect(vi.mocked(b.listThreads).mock.calls.every(([q]) => q.q === 'in:trash')).toBe(true);
  });

  it('stops instead of looping when a batch would not delete', async () => {
    const stuck = [summary('t1', ['TRASH'])];
    const b = { listThreads: vi.fn(async () => ({ threads: stuck })), deleteThreadsForever: vi.fn(async () => {}) } as unknown as MailBackend;
    await expect(deleteEveryPage(b, 'trash')).rejects.toThrow(/Open classic Gmail to finish/);
    expect(b.deleteThreadsForever).toHaveBeenCalledTimes(1);
  });
});

describe('label and filter actions', () => {
  const work = { id: 'Label_1', name: 'Work', type: 'user', color: { background: '#4986e7', text: '#ffffff' } } as const;

  function labelBackend(over: Partial<MailBackend> = {}, caps: Record<string, boolean> = { labelsEdit: true, filters: true }) {
    const b = {
      kind: 'demo',
      capabilities: caps,
      listLabels: vi.fn(async () => queryClient.getQueryData(keys.labels) ?? []),
      updateLabel: vi.fn(async (id: string, patch: object) => ({ ...work, id, ...patch })),
      deleteLabel: vi.fn(async () => {}),
      createLabel: vi.fn(async (l: { name: string }) => ({ id: 'Label_new', type: 'user', ...l })),
      createFilter: vi.fn(async (f: object) => ({ id: 'f1', ...f })),
      ...over,
    } as unknown as MailBackend;
    setBackend(b);
    return b;
  }

  beforeEach(() => {
    snacks.length = 0;
    queryClient.clear();
    queryClient.setQueryData(keys.labels, [{ ...work }]);
  });

  it('hides a label right away and Undo shows it again', async () => {
    const b = labelBackend();
    const done = mail.updateLabel({ ...work }, { hidden: true }, 'Work hidden from the menu');
    expect(queryClient.getQueryData<{ hidden?: boolean }[]>(keys.labels)?.[0]?.hidden).toBe(true);
    await done;
    expect(b.updateLabel).toHaveBeenCalledWith('Label_1', { hidden: true });
    snacks.find((s) => s.message === 'Work hidden from the menu')!.onClick!();
    await flush();
    expect(b.updateLabel).toHaveBeenLastCalledWith('Label_1', { hidden: false });
  });

  it('puts the label back and offers Retry when Gmail refuses the change', async () => {
    labelBackend({ updateLabel: vi.fn(async () => Promise.reject(new BackendError('down', 'network'))) });
    const result = await mail.updateLabel({ ...work }, { color: undefined }, 'Label color removed');
    expect(result).toBeUndefined();
    expect(queryClient.getQueryData<{ color?: object }[]>(keys.labels)?.[0]?.color).toEqual(work.color);
    expect(snacks.at(-1)?.message).toBe('Couldn\'t change “Work”.');
    expect(snacks.at(-1)?.onClick).toBeTypeOf('function');
  });

  it('restores a deleted label when the delete fails', async () => {
    labelBackend({ deleteLabel: vi.fn(async () => Promise.reject(new Error('nope'))) });
    const p = mail.deleteLabel({ ...work });
    expect(queryClient.getQueryData<unknown[]>(keys.labels)).toHaveLength(0);
    expect(await p).toBe(false);
    expect(queryClient.getQueryData<unknown[]>(keys.labels)).toHaveLength(1);
  });

  it('does nothing to labels in a mailbox that can\'t edit them', async () => {
    const b = labelBackend({}, { labelsEdit: false });
    expect(await mail.createLabel({ name: 'New' })).toBeUndefined();
    expect(await mail.deleteLabel({ ...work })).toBe(false);
    expect(b.createLabel).not.toHaveBeenCalled();
    expect(b.deleteLabel).not.toHaveBeenCalled();
  });

  it('creates a label and hands it back', async () => {
    labelBackend();
    const created = await mail.createLabel({ name: 'Receipts' }, { quiet: true });
    expect(created?.name).toBe('Receipts');
    expect(snacks).toHaveLength(0);
  });

  it('only creates filters when the mailbox supports them', async () => {
    const b = labelBackend({}, { labelsEdit: true, filters: false });
    expect(await mail.createFilter({ criteria: { from: 'a@example.com' }, action: { removeLabelIds: ['INBOX'] } }, 'Filter created')).toBe(false);
    expect(b.createFilter).not.toHaveBeenCalled();
    labelBackend();
    expect(await mail.createFilter({ criteria: { from: 'a@example.com' }, action: { removeLabelIds: ['INBOX'] } }, 'Filter created')).toBe(true);
    expect(snacks.at(-1)?.message).toBe('Filter created');
  });
});
