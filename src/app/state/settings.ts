import { create } from 'zustand';
import { cleanShortcutKeys, type ShortcutKeys } from '../features/shortcuts/bindings';
import { DEFAULT_SIDEBAR, type SidebarPrefs } from '../features/shell/sidebarLayout';
import { PICTURE_SHAPES, type PictureShape } from '../features/wallpaper/shapes';
import { DEFAULT_SEED, isPresetSeed, normalizeHex, randomSeed, type SchemeVariant } from '../theme/color';
import { crossfadeTheme } from '../theme/crossfade';
import { isUiScale } from '../../shared/uiScale';
import { cleanTabIcon, DEFAULT_TAB_ICON, type TabIcon } from '../features/tabicon/choice';
import { readKeyStrict, watchKey, writeKey } from './storage';

export type Density = 'comfortable' | 'default' | 'compact';
export type ReadingPane = 'auto' | 'right' | 'none';
export type InboxType = 'categories' | 'everything' | 'unread-first' | 'important-first' | 'starred-first';

export interface Split {
  id: string;
  name: string;
  /** Gmail search query that defines the split. */
  query: string;
  icon?: string;
}

export interface Template {
  id: string;
  name: string;
  /** Typed after "/" in compose. */
  shortcut: string;
  subject?: string;
  html: string;
}

/** Read as one inbox. */
export interface Circle {
  id: string;
  name: string;
  /** Lowercased, in the order added. */
  members: string[];
  /** Hex seed from ACCOUNT_COLORS. */
  color: string;
}

interface AccountPrefs {
  /** Shown on conversations in merged inboxes ("Work", "Studio"). */
  nickname?: string;
  /** Hex seed from ACCOUNT_COLORS. */
  color?: string;
  /** Leave this account out of All inboxes. */
  hideFromAll?: boolean;
  /** Its own tab icon, in place of `Settings.tabIcon`. */
  tabIcon?: TabIcon;
}

/** How rows in merged inboxes show their account. */
export type AccountMarker = 'badge' | 'dot' | 'chip' | 'off';

export type StartScope = 'home' | 'all' | `circle:${string}`;

/** Also where the Gmail logo leads. */
type StartView = 'inbox' | 'all';

export interface Settings {
  themeMode: 'system' | 'light' | 'dark';
  themeSource: 'google' | 'dynamic';
  seed: string;
  /** Kept while a preset is in use so its swatch can bring it back; '' for none yet. */
  customSeed: string;
  /** So it shows as chosen while it's the theme. */
  randomSeed: string;
  /** Rolled ahead so it can paint before the app loads. */
  nextRandomSeed: string;
  variant: SchemeVariant;
  contrast: number;
  density: Density;
  /** Interface size as a zoom factor, one of `UI_SCALES`. */
  uiScale: number;
  readingPane: ReadingPane;
  /** 0 lets it scale with the window. */
  listWidth: number;
  showAvatars: boolean;
  inboxType: InboxType;
  categories: { social: boolean; promotions: boolean; updates: boolean; forums: boolean };
  undoSendSeconds: 0 | 5 | 10 | 20 | 30;
  sendAndArchive: boolean;
  /** New compose windows open full screen instead of docked. Replies inside a conversation stay inline. */
  composeFullScreen: boolean;
  defaultReply: 'reply' | 'reply-all';
  externalImages: 'always' | 'ask';
  keyboardShortcuts: boolean;
  /** Arrow keys move through the list, categories and sidebar, and scroll an open conversation. */
  arrowKeys: boolean;
  /** Keys the person chose in place of Gmail's, by action. */
  shortcutKeys: ShortcutKeys;
  hoverActions: boolean;
  railExpanded: boolean;
  /** Read through `resolveSidebar`. */
  sidebar: SidebarPrefs;
  backend: 'session' | 'demo';
  splits: Split[];
  templates: Template[];
  pageSize: 25 | 50 | 100;
  showSnippets: boolean;
  showLabelChips: boolean;
  /** Copy-code, tracking, RSVP and deal chips plus summary cards. */
  smartFeatures: boolean;
  /** Null until the person picks, so it follows whether Gmail shows Gemini for the account (`geminiOn`). False hides every Gemini button, card and suggestion. */
  geminiChoice: boolean | null;
  /** On its own for long conversations, or only when asked. */
  geminiSummaries: 'auto' | 'ask';
  /** Else they come from local rules. */
  geminiReplies: boolean;
  /** Searches that read as questions get Gemini's answer above the results. */
  geminiSearch: boolean;
  notifications: boolean;
  /** The installed app's icon: the inbox's unread count, a plain dot, or nothing. */
  appBadge: 'count' | 'dot' | 'off';
  /** The browser tab's icon for every account without its own (`AccountPrefs.tabIcon`). */
  tabIcon: TabIcon;
  /** The empty reading pane shows what wants a look today. */
  glance: boolean;
  /** Like Inbox by Gmail. */
  groupByDate: boolean;
  onboarded: boolean;
  /** "auto" advances with a reading pane and returns to the list without one. */
  afterAction: 'auto' | 'older' | 'newer' | 'list';
  /** Advancing skips read conversations, like classic Gmail. Falls back to the plain neighbour when none are unread. */
  advanceToUnread: boolean;
  blockTrackers: boolean;
  attachmentReminder: boolean;
  /** Like Gmail on Android. */
  darkEmails: boolean;
  /** Mail arriving after `since` stays out of the inbox until `until` (null: until resumed). */
  inboxPause: { since: number; until: number | null } | null;
  startScope: StartScope;
  startView: StartView;
  circles: Circle[];
  /** By lowercased address. */
  accountPrefs: Record<string, AccountPrefs>;
  /** The account's photo on the sender's, a dot, a chip, or nothing. Without sender photos, badge and dot show as the chip. */
  accountMarker: AccountMarker;
  /** '' for none (your profile photo shows), or "custom:<id>" in IndexedDB. */
  wallpaper: string;
  /** Best first, offered as "From your picture". */
  wallpaperColors: string[];
  /** The shape At a glance cuts your picture or profile photo into. */
  pictureShape: PictureShape;
  /** For the picture it was made on. */
  pictureCrop: { for: string; x: number; y: number; width: number; height: number } | null;
}

export const DEFAULT_SETTINGS: Settings = {
  themeMode: 'system',
  themeSource: 'google',
  seed: DEFAULT_SEED,
  customSeed: '',
  randomSeed: '',
  nextRandomSeed: '',
  variant: 'tonal-spot',
  contrast: 0,
  density: 'default',
  uiScale: 1,
  readingPane: 'auto',
  listWidth: 0,
  showAvatars: true,
  inboxType: 'categories',
  categories: { social: true, promotions: true, updates: true, forums: false },
  undoSendSeconds: 10,
  sendAndArchive: false,
  composeFullScreen: false,
  defaultReply: 'reply',
  externalImages: 'always',
  keyboardShortcuts: true,
  arrowKeys: false,
  shortcutKeys: {},
  hoverActions: true,
  railExpanded: true,
  sidebar: DEFAULT_SIDEBAR,
  backend: 'session',
  splits: [],
  templates: [],
  pageSize: 50,
  showSnippets: true,
  showLabelChips: true,
  smartFeatures: true,
  geminiChoice: null,
  geminiSummaries: 'auto',
  geminiReplies: true,
  geminiSearch: true,
  notifications: false,
  appBadge: 'count',
  tabIcon: DEFAULT_TAB_ICON,
  glance: true,
  groupByDate: true,
  onboarded: false,
  afterAction: 'auto',
  advanceToUnread: true,
  blockTrackers: true,
  attachmentReminder: true,
  darkEmails: true,
  inboxPause: null,
  startScope: 'home',
  startView: 'inbox',
  circles: [],
  accountPrefs: {},
  accountMarker: 'badge',
  wallpaper: '',
  wallpaperColors: [],
  pictureShape: 'Cookie9Sided',
  pictureCrop: null,
};

const KEY = 'bg.settings.v1';

interface SettingsStore {
  settings: Settings;
  loaded: boolean;
  update: (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => void;
}

type SettingsPatch = Partial<Settings> | ((s: Settings) => Partial<Settings>);
/** Changes made before what's stored has been read are applied on top of it, so an early write can't put defaults over every saved setting. Storage that can't be read is never written. */
let saving: 'after-load' | 'on' | 'off' = 'after-load';
const early: SettingsPatch[] = [];
const applyPatch = (s: Settings, patch: SettingsPatch): Settings => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) });

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  loaded: false,
  update: (patch) => {
    const next = applyPatch(get().settings, patch);
    set({ settings: next });
    if (saving === 'after-load') early.push(patch);
    // Unsaved, the change still holds for this page.
    else if (saving === 'on') writeKey(KEY, next).catch(() => undefined);
  },
}));

/** Skipping any field whose type doesn't match (an old version, a hand edit). */
export function fromStorage(stored: unknown): Settings {
  const out = { ...DEFAULT_SETTINGS } as Record<string, unknown>;
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return out as unknown as Settings;
  for (const [key, value] of Object.entries(stored)) {
    const fallback = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[key];
    const fits =
      fallback === null || fallback === undefined
        ? true
        : Array.isArray(fallback)
          ? Array.isArray(value)
          : typeof value === typeof fallback && (typeof value !== 'object' || (value !== null && !Array.isArray(value)));
    if (fits) out[key] = value;
  }
  // The built-in pictures are gone: a saved one becomes no picture.
  if (typeof out.wallpaper === 'string' && !out.wallpaper.startsWith('custom:')) {
    out.wallpaper = '';
    out.wallpaperColors = [];
  }
  // Normalized, so a stored #4A5C70 still matches its own swatch.
  out.seed = normalizeHex(out.seed as string) ?? DEFAULT_SEED;
  out.customSeed = normalizeHex(out.customSeed as string) ?? '';
  out.randomSeed = normalizeHex(out.randomSeed as string) ?? '';
  out.nextRandomSeed = normalizeHex(out.nextRandomSeed as string) ?? '';
  // Before there was a custom swatch, a picked colour lived only in the seed.
  const seed = out.seed as string;
  if (!('customSeed' in stored) && !isPresetSeed(seed) && !(out.wallpaperColors as string[]).includes(seed)) out.customSeed = normalizeHex(seed) ?? '';
  // The Gmail API source is gone: a saved choice of it, and its client ID, give way to the session.
  if (out.backend !== 'session' && out.backend !== 'demo') out.backend = DEFAULT_SETTINGS.backend;
  delete out.oauthClientId;
  if (out.startView !== 'inbox' && out.startView !== 'all') out.startView = DEFAULT_SETTINGS.startView;
  if (!['count', 'dot', 'off'].includes(out.appBadge as string)) out.appBadge = DEFAULT_SETTINGS.appBadge;
  out.tabIcon = cleanTabIcon(out.tabIcon) ?? DEFAULT_SETTINGS.tabIcon;
  out.accountPrefs = Object.fromEntries(
    Object.entries(out.accountPrefs as Record<string, AccountPrefs>).map(([email, prefs]) => {
      if (!prefs || typeof prefs !== 'object' || !('tabIcon' in prefs)) return [email, prefs];
      const { tabIcon, ...rest } = prefs;
      const clean = cleanTabIcon(tabIcon);
      return [email, clean ? { ...rest, tabIcon: clean } : rest];
    }),
  );
  out.shortcutKeys = cleanShortcutKeys(out.shortcutKeys);
  if (!isUiScale(out.uiScale)) out.uiScale = 1;
  if (!PICTURE_SHAPES.some((p) => p.shape === out.pictureShape)) out.pictureShape = DEFAULT_SETTINGS.pictureShape;
  // `gemini` was on by default, so only an off was ever a choice; an on follows Gmail.
  if (!('geminiChoice' in stored) && (stored as { gemini?: unknown }).gemini === false) out.geminiChoice = false;
  if (typeof out.geminiChoice !== 'boolean') out.geminiChoice = null;
  delete out.gemini;
  return out as unknown as Settings;
}

/** Whether the theme is the random swatch's colour. */
export const isRandomTheme = (s: Pick<Settings, 'themeSource' | 'seed' | 'randomSeed'>) => s.themeSource === 'dynamic' && !!s.randomSeed && s.seed === s.randomSeed;

/** `seed` now, and the next one rolled ahead for the next load. */
function rollRandom(seed: string): Pick<Settings, 'themeSource' | 'seed' | 'randomSeed' | 'nextRandomSeed'> {
  return { themeSource: 'dynamic', seed, randomSeed: seed, nextRandomSeed: randomSeed(seed) };
}

/** Settings are shared by every tab, but each tab keeps the colour it rolled: another tab's roll changes only the colour saved for the next load. */
let tabRandom = '';
function withTabRandom(s: Settings): Settings {
  if (!isRandomTheme(s)) {
    tabRandom = '';
    return s;
  }
  tabRandom ||= s.seed;
  return { ...s, seed: tabRandom, randomSeed: tabRandom };
}

/** Away from the one it has. */
export function rollTabRandom() {
  tabRandom = randomSeed(useSettingsStore.getState().settings.seed);
  updateSettings(rollRandom(tabRandom));
}

const READ_TRIES = 3;

/** If storage can't be read, nothing is written either: this session keeps its changes in memory rather than replace what's stored with defaults. */
export async function loadSettings(overrides?: Partial<Settings>) {
  watchKey(KEY, (value) => {
    if (!value || typeof value !== 'object') return;
    saving = 'on';
    useSettingsStore.setState({ settings: { ...withTabRandom(fromStorage(value)), ...overrides }, loaded: true });
  });
  for (let i = 0; i < READ_TRIES; i++) {
    if (i) await new Promise((r) => setTimeout(r, 500 * i));
    let stored: unknown;
    try {
      stored = await readKeyStrict(KEY);
    } catch {
      continue;
    }
    let settings = fromStorage(stored);
    let changed = early.length > 0;
    // A random theme rolls on every load, to the colour saved for it last time, which theme-boot.js already painted.
    if (isRandomTheme(settings)) {
      tabRandom = settings.nextRandomSeed || randomSeed(settings.seed);
      settings = { ...settings, ...rollRandom(tabRandom) };
      changed = true;
    }
    settings = early.splice(0).reduce(applyPatch, settings);
    saving = 'on';
    if (changed) writeKey(KEY, settings).catch(() => undefined);
    useSettingsStore.setState({ settings: { ...settings, ...overrides }, loaded: true });
    return;
  }
  saving = 'off';
  early.length = 0;
  useSettingsStore.setState((s) => ({ settings: { ...s.settings, ...overrides }, loaded: true }));
}

export function useSettings<T>(selector: (s: Settings) => T): T {
  return useSettingsStore((store) => selector(store.settings));
}

const THEME_KEYS = ['themeMode', 'themeSource', 'seed', 'variant', 'contrast'] as const;

export const updateSettings = (patch: Partial<Settings> | ((s: Settings) => Partial<Settings>)) => {
  const store = useSettingsStore.getState();
  const next = typeof patch === 'function' ? patch(store.settings) : patch;
  // A new theme renders under a cross-fade of the old one.
  if (THEME_KEYS.some((k) => k in next && next[k] !== store.settings[k])) crossfadeTheme(() => useSettingsStore.getState().update(next));
  else store.update(next);
};
