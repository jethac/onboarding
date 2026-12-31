// Everything the guide shows, in one component, plus the help button and hotkey.

import { useEffect, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useGuideContext } from './context';
import { GuideBeaconsLayer, GuidePracticeBanner, GuideSpotlightOverlay } from './spotlight';
import { FirstRunDialog, GuideChecklistCard, GuideHelpDrawer, GuideHub } from './surfaces';
import { Icon, cx } from './ui';

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target.tagName === 'INPUT' ||
    target.tagName === 'TEXTAREA' ||
    target.tagName === 'SELECT'
  );
}

/**
 * Toggles the help drawer when one of `keys` is pressed (by default `?` and
 * `F1`), unless the person is typing in a field. Pass `false` to turn it off.
 */
export function useGuideHelpHotkey(keys: readonly string[] | false = ['?', 'F1']): void {
  const { controller, windowId } = useGuideContext();
  const list = keys === false ? '' : keys.join('\n');
  useEffect(() => {
    if (list === '' || typeof window === 'undefined') return undefined;
    const wanted = list.split('\n');
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      if (!wanted.includes(event.key)) return;
      if (event.key.length === 1 && isTyping(event.target)) return;
      event.preventDefault();
      controller.handleWindowEvent(windowId, 'toggle-help');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controller, windowId, list]);
}

export interface GuideLayerProps {
  /** Keys that toggle the help drawer. Default `?` and `F1`; `false` for none. */
  helpHotkey?: readonly string[] | false;
  /** Leave the practice banner out, to place `<GuidePracticeBanner inline />` yourself. */
  practiceBanner?: boolean;
  /** Extra content for the first-run dialog. */
  firstRun?: ReactNode;
}

/**
 * Every guide surface for this window: beacons, checklist card, help drawer,
 * spotlight, practice banner, Guide Hub and first-run dialog. Render it once,
 * anywhere inside the `<GuideProvider>`.
 */
export function GuideLayer({ helpHotkey, practiceBanner = true, firstRun }: GuideLayerProps) {
  useGuideHelpHotkey(helpHotkey);
  return (
    <>
      <GuideBeaconsLayer />
      <GuideChecklistCard />
      <GuideHelpDrawer />
      <GuideSpotlightOverlay />
      {practiceBanner && <GuidePracticeBanner />}
      <GuideHub />
      <FirstRunDialog>{firstRun}</FirstRunDialog>
    </>
  );
}

export interface GuideHelpButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** The panel help should describe. Left out, the panel in use. */
  panelId?: string;
}

/** A `?` button that toggles the help drawer. */
export function GuideHelpButton({ panelId = '', className, children, onClick, ...rest }: GuideHelpButtonProps) {
  const { controller, windowId, strings, theme } = useGuideContext();
  return (
    <button
      type="button"
      className={cx('ob-root', 'ob-icon-button', 'ob-help-button', className)}
      data-ob-theme={theme}
      aria-label={children === undefined ? strings.help : undefined}
      title={strings.help}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) controller.handleWindowEvent(windowId, 'toggle-help', panelId);
      }}
    >
      {children ?? <Icon name="help" size={16} />}
    </button>
  );
}
