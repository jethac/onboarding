// Small building blocks shared by the guide components.

import {
  useLayoutEffect,
  type ButtonHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { useGuideContext } from './context';

export function cx(...names: (string | false | null | undefined)[]): string {
  return names.filter(Boolean).join(' ');
}

/** Renders guide chrome into the window's overlay container, themed. */
export function Overlay({ className, children }: { className?: string; children: ReactNode }) {
  const { container, theme } = useGuideContext();
  const target = container ?? (typeof document === 'undefined' ? null : document.body);
  if (!target) return null;
  return createPortal(
    <div className={cx('ob-root', className)} data-ob-theme={theme}>
      {children}
    </div>,
    target,
  );
}

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'success';

export interface GuideButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'xs' | 'sm';
  fullWidth?: boolean;
}

export function Button({
  variant = 'outline',
  size = 'xs',
  fullWidth,
  className,
  type = 'button',
  ...rest
}: GuideButtonProps) {
  return (
    <button
      type={type}
      className={cx(
        'ob-button',
        `ob-button--${variant}`,
        `ob-button--${size}`,
        fullWidth && 'ob-button--full',
        className,
      )}
      {...rest}
    />
  );
}

export function IconButton({
  label,
  icon,
  className,
  ...rest
}: { label: string; icon: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx('ob-icon-button', className)}
      aria-label={label}
      title={label}
      {...rest}
    >
      {icon}
    </button>
  );
}

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

export function Badge({
  tone = 'neutral',
  mono,
  children,
}: {
  tone?: BadgeTone;
  mono?: boolean;
  children: ReactNode;
}) {
  return <span className={cx('ob-badge', `ob-badge--${tone}`, mono && 'ob-badge--mono')}>{children}</span>;
}

export function ShortcutRow({ keys, description }: { keys: string; description: string }) {
  return (
    <li className="ob-shortcut">
      <span className="ob-shortcut__text">{description}</span>
      <kbd className="ob-keycap">{keys}</kbd>
    </li>
  );
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return <h3 className="ob-section-label">{children}</h3>;
}

export type IconName =
  | 'close'
  | 'book'
  | 'search'
  | 'check'
  | 'circle-check'
  | 'chevron-down'
  | 'chevron-up'
  | 'info'
  | 'sparkles'
  | 'settings'
  | 'filter'
  | 'lock'
  | 'key'
  | 'help';

const ICON_PATHS: Record<IconName, string> = {
  close: 'M6 6l12 12M18 6L6 18',
  book: 'M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5m0-13c2-1.5 5-2 8.5-1.5v13c-3.5-.5-6.5 0-8.5 1.5m0-13v13',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM20 20l-4.6-4.6',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  'circle-check': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l3 3 5-6',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-up': 'M6 15l6-6 6 6',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5.5M12 7.5v.5',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z',
  settings:
    'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19 12c0-.5 0-.9-.1-1.3l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2.2-1.3L14 3h-4l-.4 2.5a7 7 0 0 0-2.2 1.3l-2.3-1-2 3.4 2 1.5a7 7 0 0 0 0 2.6l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2.2 1.3L10 21h4l.4-2.5a7 7 0 0 0 2.2-1.3l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.3z',
  filter: 'M4 5h16l-6 7.5V19l-4-2v-4.5L4 5z',
  lock: 'M6 11h12v9H6v-9zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  key: 'M14.5 9.5a4 4 0 1 0-3.8 4l1.3 1.5h2v2h2v2h3v-3l-5-5a4 4 0 0 0 .5-1.5zM8 8.5v0',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.7.4-1.2 1-1.2 1.8M12 16.5v.5',
};

export function Icon({ name, size = 14 }: { name: IconName; size?: number }) {
  return (
    <svg
      className="ob-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Keeps Tab inside `container`. For the guide's two modal surfaces. */
export function trapTab(event: KeyboardEvent<HTMLElement>, container: HTMLElement | null): void {
  if (event.key !== 'Tab' || !container) return;
  const items = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (items.length === 0) {
    event.preventDefault();
    container.focus();
    return;
  }
  const first = items[0]!;
  const last = items[items.length - 1]!;
  const active = container.ownerDocument.activeElement;
  if (event.shiftKey && (active === first || active === container)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

/**
 * Hands the keyboard back when a guide surface goes away while holding it:
 * focus returns to what had it before the surface appeared. With
 * `takeFocus`, the surface takes the keyboard when it appears.
 */
export function useFocusReturn(ref: RefObject<HTMLElement | null>, takeFocus: boolean): void {
  useLayoutEffect(() => {
    const surface = ref.current;
    if (!surface) return undefined;
    const doc = surface.ownerDocument;
    const previous = doc.activeElement instanceof HTMLElement ? doc.activeElement : null;
    if (takeFocus && !surface.contains(doc.activeElement)) {
      (surface.querySelector<HTMLElement>('[data-autofocus]') ?? surface).focus();
    }
    return () => {
      const active = doc.activeElement;
      const held = active === null || active === doc.body || surface.contains(active);
      if (held && previous && previous.isConnected && previous !== doc.body) previous.focus();
    };
  }, [ref, takeFocus]);
}
