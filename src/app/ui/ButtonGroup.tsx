import type { KeyboardEvent, ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { Ripple } from './Ripple';
import { cx } from './Button';
import { SwapIcon } from './feedback';

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Single select. Outer corners stay round, inner ones small, the selected segment morphs to a pill.
 * One Tab stop; arrow keys, Home and End move along it. With `selectOnFocus` off the arrows only move focus
 * and Enter or Space picks, for choices that send something (an RSVP mails the organizer each time).
 */
export function ConnectedButtonGroup<T extends string>({
  value,
  onChange,
  options,
  label,
  size = 's',
  selectOnFocus = true,
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; icon?: IconName }[];
  label: string;
  size?: 'xs' | 's' | 'm';
  selectOnFocus?: boolean;
}) {
  const checked = options.findIndex((o) => o.value === value);
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(':scope > [role="radio"]')];
    const from = items.indexOf(e.target as HTMLButtonElement);
    if (from < 0) return;
    let to: number;
    if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = items.length - 1;
    else if (e.key in STEP) {
      const rtl = getComputedStyle(e.currentTarget).direction === 'rtl' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight');
      to = (from + STEP[e.key]! * (rtl ? -1 : 1) + items.length) % items.length;
    } else return;
    // Handled here, so a list row or the shortcuts underneath don't also move.
    e.preventDefault();
    e.stopPropagation();
    items[to]!.focus();
    if (selectOnFocus && to !== checked) onChange(options[to]!.value);
  };
  return (
    <div className={cx('button-group', `m3-size--${size}`)} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            // A single Tab stop: the checked option, or the first while none is.
            tabIndex={i === (checked < 0 ? 0 : checked) ? 0 : -1}
            className="button-group__item"
            data-selected={selected || undefined}
            // Like a radio, the checked option does nothing: an RSVP picked again would send the organizer another reply.
            onClick={() => !selected && onChange(o.value)}
          >
            {o.icon ? (
              <SwapIcon from={o.icon} to="check" on={selected} size={20} className="button-group__lead" />
            ) : (
              <span className="button-group__lead button-group__lead--grow" aria-hidden="true">
                <Icon name="check" size={20} />
              </span>
            )}
            <span>{o.label}</span>
            <Ripple />
          </button>
        );
      })}
    </div>
  );
}
