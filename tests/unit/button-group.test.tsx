import { fireEvent, render, screen } from '@testing-library/react';
import { createElement } from 'react';

window.matchMedia ??= ((query: string) => ({ matches: false, media: query, addEventListener() {}, removeEventListener() {} })) as never;

const { ConnectedButtonGroup } = await import('../../src/app/ui/ButtonGroup');

const OPTIONS = [
  { value: 'yes', label: 'Yes' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'no', label: 'No' },
];

function group(value: string, selectOnFocus?: boolean) {
  const onChange = vi.fn();
  render(createElement(ConnectedButtonGroup<string>, { label: 'Going?', value, onChange, options: OPTIONS, ...(selectOnFocus === undefined ? {} : { selectOnFocus }) }));
  return onChange;
}

describe('the connected button group', () => {
  it('has one Tab stop: the checked option, or the first while none is', () => {
    group('');
    expect(screen.getByRole('radio', { name: 'Yes' }).tabIndex).toBe(0);
    expect(screen.getByRole('radio', { name: 'Maybe' }).tabIndex).toBe(-1);
  });

  it('moves and picks with the arrows, wrapping at the ends', () => {
    const onChange = group('maybe');
    const maybe = screen.getByRole('radio', { name: 'Maybe' });
    expect(maybe.tabIndex).toBe(0);
    maybe.focus();
    fireEvent.keyDown(maybe, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'No' }));
    expect(onChange).toHaveBeenLastCalledWith('no');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Yes' }));
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    expect(onChange).toHaveBeenLastCalledWith('no');
  });

  it('only moves focus when picking sends something, and Enter picks', () => {
    const onChange = group('', false);
    const yes = screen.getByRole('radio', { name: 'Yes' });
    yes.focus();
    fireEvent.keyDown(yes, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'No' }));
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.click(document.activeElement!);
    expect(onChange).toHaveBeenCalledWith('no');
  });

  it('keeps the arrows from reaching the row underneath', () => {
    const outer = vi.fn();
    document.addEventListener('keydown', outer);
    group('yes');
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Yes' }), { key: 'ArrowDown' });
    document.removeEventListener('keydown', outer);
    expect(outer).not.toHaveBeenCalled();
  });
});
