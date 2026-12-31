// Provider and hooks: connects a GuideController to one window of a React app.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  DEFAULT_WINDOW_ID,
  createGuide,
  type GuideController,
  type GuideControllerOptions,
  type GuideEventKind,
  type GuideManifest,
  type GuideManifestInput,
  type GuidePanelHost,
  type GuideView,
  type PracticeHook,
  type Rect,
} from '../core';
import { DEFAULT_STRINGS, type GuideStrings } from './strings';

export type GuideTheme = 'light' | 'dark' | 'auto';

interface PanelEntry {
  element(): Element | null;
  isActive(): boolean;
  activate?(): boolean | void;
}

/** The panels mounted with `<GuidePanel>` in one window. */
export class PanelRegistry implements GuidePanelHost {
  private panels = new Map<string, PanelEntry>();

  register(panelId: string, entry: PanelEntry): () => void {
    this.panels.set(panelId, entry);
    return () => {
      if (this.panels.get(panelId) === entry) this.panels.delete(panelId);
    };
  }

  panelIds(): string[] {
    return [...this.panels.keys()];
  }

  panelRect(panelId: string): Rect | null {
    const entry = this.panels.get(panelId);
    const element = entry?.element();
    if (!entry || !element || !entry.isActive() || !element.isConnected) return null;
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return { x: rect.left, y: rect.top, w: rect.width, h: rect.height };
  }

  activatePanel(panelId: string): boolean {
    const activate = this.panels.get(panelId)?.activate;
    return activate ? activate() !== false : false;
  }
}

export interface GuideContextValue {
  controller: GuideController;
  windowId: string;
  strings: GuideStrings;
  theme: GuideTheme;
  /** Where overlays are rendered. `null` means the document body. */
  container: Element | null;
  panels: PanelRegistry;
  /** Size of the window's viewport in CSS pixels. */
  viewport: readonly [number, number];
  /** How many modal dialogs are open; the spotlight waits behind them. */
  modalDepth: number;
  pushModal(): () => void;
  /** Registers a function that reports an anchor's geometry again. */
  registerMeasure(measure: () => void): () => void;
}

const GuideContext = createContext<GuideContextValue | null>(null);

export interface GuideProviderProps {
  /** The guide. Create it once, with `createGuide` or `useGuideController`. */
  controller: GuideController;
  /** This window's id. Give each browser window or popup its own. */
  windowId?: string;
  /** Replaces any of the built-in English strings. */
  strings?: Partial<GuideStrings>;
  theme?: GuideTheme;
  /** Where overlays are portalled. Defaults to `document.body`. */
  container?: Element | null;
  /** Runs actions that have no `useGuideAction` handler. */
  onAction?: (actionId: string) => void;
  practiceHook?: Partial<PracticeHook>;
  /** Your own tab or docking system, instead of `<GuidePanel>` wrappers. */
  panelHost?: GuidePanelHost;
  locale?: string;
  children?: ReactNode;
}

/**
 * Connects `controller` to this window: reports the viewport size, keeps
 * anchors measured and makes the guide available to the components and hooks
 * below it. Render `<GuideLayer />` inside it to show the guide.
 */
export function GuideProvider({
  controller,
  windowId = DEFAULT_WINDOW_ID,
  strings,
  theme = 'auto',
  container = null,
  onAction,
  practiceHook,
  panelHost,
  locale,
  children,
}: GuideProviderProps) {
  const [panels] = useState(() => new PanelRegistry());
  const measures = useRef(new Set<() => void>());
  const [viewport, setViewport] = useState<readonly [number, number]>([0, 0]);
  const [modalDepth, setModalDepth] = useState(0);

  const registerMeasure = useCallback((measure: () => void) => {
    measures.current.add(measure);
    return () => {
      measures.current.delete(measure);
    };
  }, []);

  const pushModal = useCallback(() => {
    setModalDepth((depth) => depth + 1);
    return () => setModalDepth((depth) => Math.max(0, depth - 1));
  }, []);

  useEffect(() => {
    controller.attachWindow(windowId, {
      refreshAnchors: () => {
        if (measures.current.size === 0) return false;
        for (const measure of [...measures.current]) measure();
        return true;
      },
    });
    const host = panelHost ?? panels;
    controller.attachPanels(windowId, host);

    const view = typeof window === 'undefined' ? undefined : window;
    if (!view) return () => controller.detachWindow(windowId);
    const root = view.document.documentElement;

    const resize = () => {
      const width = root.clientWidth || view.innerWidth;
      const height = root.clientHeight || view.innerHeight;
      if (width > 0 && height > 0) {
        controller.setWindowSize(windowId, width, height);
        setViewport((old) => (old[0] === width && old[1] === height ? old : [width, height]));
      }
    };
    const hasFrames = typeof view.requestAnimationFrame === 'function';
    const later = (run: () => void): number =>
      hasFrames ? view.requestAnimationFrame(run) : view.setTimeout(run, 16);
    let frame = 0;
    const remeasure = () => {
      if (frame !== 0) return;
      frame = later(() => {
        frame = 0;
        resize();
        for (const measure of [...measures.current]) measure();
        // Panels moved too, even if no anchor did.
        controller.invalidate();
      });
    };

    resize();
    view.addEventListener('resize', remeasure);
    view.addEventListener('scroll', remeasure, true);
    view.addEventListener('transitionend', remeasure, true);
    view.addEventListener('animationend', remeasure, true);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(remeasure);
    observer?.observe(root);
    if (view.document.body) observer?.observe(view.document.body);

    return () => {
      if (frame !== 0) (hasFrames ? view.cancelAnimationFrame(frame) : view.clearTimeout(frame));
      view.removeEventListener('resize', remeasure);
      view.removeEventListener('scroll', remeasure, true);
      view.removeEventListener('transitionend', remeasure, true);
      view.removeEventListener('animationend', remeasure, true);
      observer?.disconnect();
      controller.detachPanels(windowId, host);
      controller.detachWindow(windowId);
    };
  }, [controller, windowId, panelHost, panels]);

  const actionRef = useRef(onAction);
  actionRef.current = onAction;
  const hasAction = onAction !== undefined;
  useEffect(() => {
    if (!hasAction) return undefined;
    controller.setActionCallback((actionId) => actionRef.current?.(actionId));
    return () => controller.setActionCallback(undefined);
  }, [controller, hasAction]);

  useEffect(() => {
    if (!practiceHook) return undefined;
    controller.setPracticeHook(practiceHook);
    return () => controller.setPracticeHook(undefined);
  }, [controller, practiceHook]);

  useEffect(() => {
    if (locale !== undefined) controller.setLocale(locale);
  }, [controller, locale]);

  const merged = useMemo(() => ({ ...DEFAULT_STRINGS, ...strings }), [strings]);
  const value = useMemo<GuideContextValue>(
    () => ({
      controller,
      windowId,
      strings: merged,
      theme,
      container,
      panels,
      viewport,
      modalDepth,
      pushModal,
      registerMeasure,
    }),
    [controller, windowId, merged, theme, container, panels, viewport, modalDepth, pushModal, registerMeasure],
  );

  return <GuideContext.Provider value={value}>{children}</GuideContext.Provider>;
}

/** The guide's context. Throws outside a `<GuideProvider>`. */
export function useGuideContext(): GuideContextValue {
  const context = useContext(GuideContext);
  if (!context) throw new Error('Guide components and hooks need a <GuideProvider> above them.');
  return context;
}

/** The guide's context, or `null` outside a `<GuideProvider>`. */
export function useOptionalGuideContext(): GuideContextValue | null {
  return useContext(GuideContext);
}

/** The guide's current view for this window. Re-renders when it changes. */
export function useGuideView(): GuideView {
  const { controller, windowId } = useGuideContext();
  const snapshot = useCallback(() => controller.windowView(windowId), [controller, windowId]);
  return useSyncExternalStore(controller.subscribe, snapshot, snapshot);
}

export interface GuideApi {
  controller: GuideController;
  windowId: string;
  /** Sends a guide event from this window. */
  send(kind: GuideEventKind, arg?: string): boolean;
  startTour(tourId: string): boolean;
  /** Points at the control with this anchor id. */
  showMe(anchorId: string): boolean;
  openHelp(panelId?: string): void;
  toggleHelp(panelId?: string): void;
  openHub(): void;
  openChecklist(): void;
  /** Tells the guide something really happened, such as a finished export. */
  recordEvent(eventId: string): void;
  /** Tells the guide an action ran. Not needed for actions run with `invoke`. */
  recordAction(actionId: string): void;
  /** Runs an action through the guide: recorded, and stopped in practice mode if blocked. */
  invoke(actionId: string): boolean;
  isActionBlocked(actionId: string): boolean;
  resetGuide(): void;
}

/** Commands for the guide. Stable between renders; does not subscribe to the view. */
export function useGuide(): GuideApi {
  const { controller, windowId } = useGuideContext();
  return useMemo<GuideApi>(() => {
    const send = (kind: GuideEventKind, arg = '') => controller.handleWindowEvent(windowId, kind, arg);
    return {
      controller,
      windowId,
      send,
      startTour: (tourId) => send('start-tour', tourId),
      showMe: (anchorId) => send('show-me', anchorId),
      openHelp: (panelId = '') => void send('open-help', panelId),
      toggleHelp: (panelId = '') => void send('toggle-help', panelId),
      openHub: () => void send('open-hub'),
      openChecklist: () => void send('open-checklist'),
      recordEvent: (eventId) => controller.recordEvent(eventId),
      recordAction: (actionId) => controller.recordAction(actionId),
      invoke: (actionId) => controller.invoke(actionId),
      isActionBlocked: (actionId) => controller.isActionBlocked(actionId),
      resetGuide: () => controller.resetGuide(),
    };
  }, [controller, windowId]);
}

/**
 * Registers what `actionId` does and returns the function to call for it.
 * Calling that function runs the handler, records the action for tours and
 * checklists, and does nothing while practice mode blocks the action.
 */
export function useGuideAction(actionId: string, handler: () => void): () => boolean {
  const { controller } = useGuideContext();
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(
    () => controller.registerAction(actionId, () => latest.current()),
    [controller, actionId],
  );
  return useCallback(() => controller.invoke(actionId), [controller, actionId]);
}

/** Registers how to apply the layout a role's `layout_id` names. */
export function useGuideRoleLayout(layoutId: string, apply: () => void): void {
  const { controller } = useGuideContext();
  const latest = useRef(apply);
  latest.current = apply;
  useEffect(
    () => controller.addRoleLayout(layoutId, () => latest.current()),
    [controller, layoutId],
  );
}

/** Tells the guide one of your modal dialogs is open, so the spotlight waits behind it. */
export function useGuideModal(open: boolean): void {
  const { pushModal } = useGuideContext();
  useEffect(() => (open ? pushModal() : undefined), [open, pushModal]);
}

/** Creates the controller once for the life of the component. */
export function useGuideController(
  manifest: GuideManifestInput | GuideManifest | string,
  options?: GuideControllerOptions,
): GuideController {
  const [controller] = useState(() => createGuide(manifest, options));
  return controller;
}
