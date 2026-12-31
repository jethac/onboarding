// Anchors report where a control is; panels report which part of the app is in use.

import {
  createElement,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { useGuideContext } from './context';

export interface GuideAnchorOptions {
  /** The control's visible name. Defaults to its `aria-label` or text. */
  label?: string;
  /** Whether the control shows a name. Defaults to whether a label was found. */
  named?: boolean;
  /** Set `false` while the control is there but not usable as a target. */
  visible?: boolean;
  /** The element has no box of its own (`display: contents`): measure its children. */
  contents?: boolean;
}

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isShown(element: Element): boolean {
  const check = (element as Element & { checkVisibility?: (options?: object) => boolean })
    .checkVisibility;
  return typeof check === 'function'
    ? check.call(element, { checkVisibilityCSS: true, visibilityProperty: true })
    : true;
}

function measureBox(element: Element, contents: boolean): { box: Box; shown: boolean } {
  if (!contents) {
    const rect = element.getBoundingClientRect();
    return { box: rect, shown: isShown(element) };
  }
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const child of Array.from(element.children)) {
    const rect = child.getBoundingClientRect();
    if ((rect.width <= 0 && rect.height <= 0) || !isShown(child)) continue;
    left = Math.min(left, rect.left);
    top = Math.min(top, rect.top);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (left === Infinity) return { box: { left: 0, top: 0, width: 0, height: 0 }, shown: false };
  return { box: { left, top, width: right - left, height: bottom - top }, shown: true };
}

function nameOf(element: Element, contents: boolean): string {
  const subject = contents ? (element.firstElementChild ?? element) : element;
  const name =
    subject.getAttribute('aria-label') ?? subject.getAttribute('title') ?? subject.textContent ?? '';
  return name.replace(/\s+/g, ' ').trim().slice(0, 80);
}

/**
 * Makes an element a target for tours, beacons and "Show me". Returns a ref
 * callback for the element.
 *
 * ```tsx
 * const ref = useGuideAnchor('btn-export', { label: 'Export' });
 * return <button ref={ref}>Export</button>;
 * ```
 */
export function useGuideAnchor(
  anchorId: string,
  options: GuideAnchorOptions = {},
): (element: Element | null) => void {
  const { controller, windowId, registerMeasure } = useGuideContext();
  const { label, named, visible = true, contents = false } = options;
  const [element, setElement] = useState<Element | null>(null);
  const measureRef = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!element || anchorId === '') return undefined;
    const measure = () => {
      const { box, shown } = measureBox(element, contents);
      const resolved = label ?? nameOf(element, contents);
      controller.reportAnchor({
        anchorId,
        windowId,
        x: box.left,
        y: box.top,
        width: box.width,
        height: box.height,
        visible: visible && shown && element.isConnected && box.width > 0 && box.height > 0,
        named: named ?? resolved !== '',
        label: resolved,
      });
    };
    measureRef.current = measure;
    measure();
    const unregister = registerMeasure(measure);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    if (contents) for (const child of Array.from(element.children)) observer?.observe(child);
    else observer?.observe(element);
    return () => {
      measureRef.current = undefined;
      unregister();
      observer?.disconnect();
      controller.unmountAnchor(windowId, anchorId);
    };
  }, [element, anchorId, label, named, visible, contents, controller, windowId, registerMeasure]);

  // The control may have moved in any render of its owner.
  useEffect(() => {
    measureRef.current?.();
  });

  return useCallback((node: Element | null) => setElement(node), []);
}

export interface GuideAnchorProps extends Omit<HTMLAttributes<HTMLElement>, 'id'> {
  /** The anchor id the manifest refers to. */
  id: string;
  label?: string;
  named?: boolean;
  /** Set `false` while the control is there but not usable as a target. */
  visible?: boolean;
  /**
   * Element to render. Left out, the anchor adds no box to the layout
   * (`display: contents`) and the target is whatever it wraps.
   */
  as?: ElementType;
  children?: ReactNode;
}

/**
 * Wraps a control so the guide can point at it. Without `as` it is
 * layout-transparent: it changes nothing about how its children are laid out.
 *
 * ```tsx
 * <GuideAnchor id="btn-add" label="Add piece">
 *   <button onClick={add}>Add piece</button>
 * </GuideAnchor>
 * ```
 */
export function GuideAnchor({
  id,
  label,
  named,
  visible,
  as,
  children,
  style,
  ...rest
}: GuideAnchorProps) {
  const ref = useGuideAnchor(id, { label, named, visible, contents: as === undefined });
  return createElement(
    as ?? 'span',
    {
      ...rest,
      ref,
      'data-guide-anchor': id,
      style: as === undefined ? { display: 'contents', ...style } : style,
    },
    children,
  );
}

export interface GuidePanelProps extends Omit<HTMLAttributes<HTMLElement>, 'id'> {
  /** The panel id the manifest refers to. */
  id: string;
  /** `false` while the panel is not showing, for example an inactive tab. */
  active?: boolean;
  /** Brings the panel forward (select its tab). Return `false` if it cannot. */
  onActivate?: () => boolean | void;
  as?: ElementType;
  children?: ReactNode;
}

/**
 * Marks a region of the app as a panel: help follows the panel in use, "visit
 * this panel" checklist items complete, targets are clipped to it, and tour
 * steps can bring it forward through `onActivate`.
 *
 * Keep it mounted while inactive (hide it, or render no children) so the
 * guide knows the panel exists and can be brought forward.
 */
export function GuidePanel({
  id,
  active = true,
  onActivate,
  as,
  children,
  onPointerDownCapture,
  onFocusCapture,
  onPointerEnter,
  ...rest
}: GuidePanelProps) {
  const { controller, windowId, panels } = useGuideContext();
  const element = useRef<HTMLElement | null>(null);
  const state = useRef({ active, onActivate });
  state.current = { active, onActivate };
  const canActivate = onActivate !== undefined;

  useEffect(() => {
    const unregister = panels.register(id, {
      element: () => element.current,
      isActive: () => state.current.active,
      activate: canActivate ? () => state.current.onActivate?.() : undefined,
    });
    controller.invalidate();
    return () => {
      unregister();
      controller.invalidate();
    };
  }, [controller, panels, id, canActivate]);

  useEffect(() => {
    controller.invalidate();
  }, [controller, active]);

  return createElement(
    as ?? 'div',
    {
      ...rest,
      ref: element,
      'data-guide-panel': id,
      onPointerDownCapture: (event: React.PointerEvent<HTMLElement>) => {
        controller.handleWindowEvent(windowId, 'set-active-panel', id);
        onPointerDownCapture?.(event);
      },
      onFocusCapture: (event: React.FocusEvent<HTMLElement>) => {
        controller.handleWindowEvent(windowId, 'set-active-panel', id);
        onFocusCapture?.(event);
      },
      onPointerEnter: (event: React.PointerEvent<HTMLElement>) => {
        controller.handleWindowEvent(windowId, 'hover-panel', id);
        onPointerEnter?.(event);
      },
    },
    children,
  );
}
