// Guide state machine: tours, beacons, checklist, help, hub search, practice
// mode, multi-window anchors and private persistence. No React, no DOM.

import { AnchorRegistry, anchorBounds, isRenderable, type AnchorRect } from './anchors';
import {
  emptyStateSpec,
  findBeacon,
  findChecklistItem,
  findPanel,
  findRole,
  findTopic,
  findTour,
  referencesEvent,
  resolveText,
  type ChecklistItemSpec,
  type ChecklistKind,
  type EmptyStateKind,
  type GuideManifest,
  type ShortcutSpec,
  type StepKind,
  type TopicSpec,
  type TourSpec,
  type TourStepSpec,
} from './manifest';
import {
  GuidePersistence,
  cloneProgress,
  emptyProgress,
  type GuideProgress,
  type GuideStore,
} from './persistence';
import {
  DEFAULT_CARD_HEIGHT,
  DEFAULT_CARD_WIDTH,
  DEFAULT_GAP,
  DEFAULT_MARGIN,
  centerCard,
  placeCard,
  type CardSide,
  type Rect,
} from './placement';
import { matchesRole, searchManifest } from './search';

/** Window id used when none is given. */
export const DEFAULT_WINDOW_ID = 'main';
/** Window size assumed until a window reports its own. */
export const DEFAULT_WINDOW_SIZE: readonly [number, number] = [1280, 800];
/** The least of a target that must be visible to point at it, in pixels. */
const MIN_VISIBLE_TARGET = 12;

/** Recorded when a person opens the help drawer. */
export const EVENT_HELP_OPENED = 'shell.help_opened';
/** For hosts to record when a person opens their layouts menu. */
export const EVENT_LAYOUTS_OPENED = 'shell.layouts_opened';
/** For hosts to record when a person opens their command palette. */
export const EVENT_PALETTE_OPENED = 'shell.palette_opened';
/** Events that need no application inventory in `checkCoverage`. */
export const SHELL_EVENTS: readonly string[] = [
  EVENT_HELP_OPENED,
  EVENT_LAYOUTS_OPENED,
  EVENT_PALETTE_OPENED,
];

/** Text the controller itself writes into the view. */
export interface GuideMessages {
  /** Banner shown while a practice lesson runs. */
  practiceBanner: string;
  /** Banner shown after practice mode stopped an action. */
  blockedPracticeBanner: string;
  /** Card heading of a "Show me" pointer. */
  showMeTitle: string;
  /** Card text of a "Show me" pointer. */
  showMeBody(windowId: string, severalWindows: boolean): string;
}

export const DEFAULT_MESSAGES: GuideMessages = {
  practiceBanner: 'Practice mode — changes made during this lesson are discarded when you exit.',
  blockedPracticeBanner: 'That action is off during practice. Exit practice to use it.',
  showMeTitle: 'Show me',
  showMeBody: (windowId, severalWindows) =>
    severalWindows ? `Look here in the "${windowId}" window.` : 'Here it is.',
};

export interface GuideRoleOption {
  id: string;
  label: string;
  description: string;
  layoutId: string;
}

export interface GuideChecklistItemView {
  id: string;
  title: string;
  summary: string;
  completed: boolean;
  tourId: string;
  actionId: string;
  panelId: string;
  kind: ChecklistKind;
  /** Nothing completes it automatically, so the person ticks it. */
  manual: boolean;
}

export interface GuideTourSummary {
  id: string;
  title: string;
  description: string;
  stepCount: number;
  completed: boolean;
  practice: boolean;
}

export interface GuideTopicItemView {
  id: string;
  question: string;
  answer: string;
  tourId: string;
  anchorId: string;
  actionId: string;
  terms: string;
}

export interface GuideHelpTask {
  label: string;
  actionId: string;
  tourId: string;
  anchorId: string;
}

export interface GuideShortcutView {
  keys: string;
  description: string;
}

export interface GuideBeaconView {
  id: string;
  anchorId: string;
  windowId: string;
  title: string;
  body: string;
  actionLabel: string;
  actionId: string;
  tourId: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GuideSpotlightView {
  active: boolean;
  windowId: string;
  tourId: string;
  tourTitle: string;
  stepId: string;
  stepIndex: number;
  stepCount: number;
  kind: StepKind;
  title: string;
  body: string;
  prompt: string;
  checkPrompt: string;
  practiceActive: boolean;
  canBack: boolean;
  canNext: boolean;
  targetVisible: boolean;
  targetX: number;
  targetY: number;
  targetW: number;
  targetH: number;
  cardX: number;
  cardY: number;
  cardW: number;
  cardH: number;
  cardSide: CardSide;
}

/** An empty state resolved for the current locale. */
export interface EmptyStateView {
  kind: EmptyStateKind;
  title: string;
  description: string;
  primaryLabel: string;
  primaryActionId: string;
  secondaryLabel: string;
  secondaryActionId: string;
  guideTopicId: string;
}

/** Everything the guide components render, as plain data. */
export interface GuideView {
  locale: string;
  activePanelId: string;
  activeRoleId: string;
  activeRoleLabel: string;
  practiceActive: boolean;
  practiceBanner: string;
  showEverything: boolean;
  firstRunOpen: boolean;
  helpOpen: boolean;
  hubOpen: boolean;
  checklistOpen: boolean;
  roles: GuideRoleOption[];
  welcomeTitle: string;
  welcomeBody: string;
  helpTitle: string;
  helpPurpose: string;
  helpTasks: GuideHelpTask[];
  panelShortcuts: GuideShortcutView[];
  globalShortcuts: GuideShortcutView[];
  helpTours: GuideTourSummary[];
  searchQuery: string;
  checklist: GuideChecklistItemView[];
  checklistDone: number;
  checklistTotal: number;
  tours: GuideTourSummary[];
  topics: GuideTopicItemView[];
  spotlight: GuideSpotlightView;
  beacons: GuideBeaconView[];
}

/** One window's connection to the controller. Every member is optional. */
export interface GuideSink {
  /** Receives the window's view whenever it changes. */
  publish?(view: GuideView): void;
  /** Runs an application action the controller has no handler for. */
  runAction?(actionId: string): boolean;
  /**
   * Asks every mounted anchor to report again, synchronously. Returns `false`
   * when the window has no anchors that can answer.
   */
  refreshAnchors?(serial: number): boolean;
}

/** The application's sandbox for practice lessons. */
export interface PracticeHook {
  /** Enters a discardable sandbox. Throw, or return `false`, to refuse. */
  enterSandbox(tourId: string): void | boolean;
  /** Leaves the sandbox, discarding what was changed during practice. */
  exitSandboxDiscard(tourId: string): void;
  /** Whether `actionId` is a long or destructive job that practice must stop. */
  isActionBlocked(actionId: string): boolean;
}

const NOOP_PRACTICE_HOOK: PracticeHook = {
  enterSandbox: () => undefined,
  exitSandboxDiscard: () => undefined,
  isActionBlocked: () => false,
};

/**
 * What the controller needs to know about a window's panels (tabs, docks,
 * sidebars): which exist, where each can be seen, and how to bring one forward.
 */
export interface GuidePanelHost {
  /** Panels this window owns, shown or not. */
  panelIds(): string[];
  /**
   * Where the panel can be seen, in window coordinates, or `null` while it is
   * hidden (an inactive tab, a collapsed sidebar).
   */
  panelRect(panelId: string): Rect | null;
  /** Brings the panel forward. Returns `false` if it cannot. */
  activatePanel(panelId: string): boolean;
  /** Named layouts the window can switch to. */
  layoutIds?(): string[];
  applyLayout?(layoutId: string): boolean;
  /** Snapshot of the arrangement, restored after practice and by "show everything". */
  captureLayout?(): unknown;
  restoreLayout?(snapshot: unknown): void;
}

/** Events the guide components send, and applications may send too. */
export type GuideEventKind =
  | 'open-help'
  | 'close-help'
  | 'toggle-help'
  | 'open-hub'
  | 'close-hub'
  | 'toggle-hub'
  | 'open-checklist'
  | 'close-checklist'
  | 'toggle-checklist'
  | 'open-checklist-item'
  | 'complete-checklist'
  | 'open-first-run'
  | 'dismiss-first-run'
  | 'first-run-start'
  | 'open-topic'
  | 'select-role'
  | 'show-everything'
  | 'start-tour'
  | 'start-practice'
  | 'exit-practice'
  | 'tour-next'
  | 'tour-back'
  | 'tour-skip'
  | 'tour-cancel'
  | 'tour-check-confirm'
  | 'run-action'
  | 'record-action'
  | 'record-event'
  | 'show-me'
  | 'dismiss-beacon'
  | 'beacon-action'
  | 'search-changed'
  | 'reset-guide'
  | 'set-active-panel'
  | 'hover-panel';

export interface GuideScheduler {
  setTimeout(callback: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface GuideControllerOptions {
  /** Where progress is kept. Without it, progress lasts as long as the controller. */
  store?: GuideStore | GuidePersistence;
  /** Namespace in `store`. Defaults to `onboarding.guide`. */
  namespace?: string;
  /** Starting locale. Defaults to the manifest's `default_locale`. */
  locale?: string;
  messages?: Partial<GuideMessages>;
  /**
   * How long a control that went away, or a panel that was just brought
   * forward, gets to (re)mount before its step is skipped. Default 120 ms.
   */
  anchorGraceMs?: number;
  /** How often anchors are re-checked while a spotlight shows. Default 500 ms; 0 turns it off. */
  anchorRefreshMs?: number;
  scheduler?: GuideScheduler;
}

interface WindowEntry {
  windowId: string;
  sink: GuideSink;
  view: GuideView;
  json: string;
}

interface ActiveTour {
  tourId: string;
  stepIndex: number;
  practice: boolean;
  completedSteps: Set<number>;
  skippedRequiredSteps: Set<number>;
}

const SURFACE_EVENTS: readonly string[] = [
  'open-help',
  'toggle-help',
  'open-hub',
  'toggle-hub',
  'open-checklist',
  'toggle-checklist',
  'open-first-run',
];

function inactiveSpotlight(): GuideSpotlightView {
  return {
    active: false,
    windowId: '',
    tourId: '',
    tourTitle: '',
    stepId: '',
    stepIndex: 0,
    stepCount: 0,
    kind: 'info',
    title: '',
    body: '',
    prompt: '',
    checkPrompt: '',
    practiceActive: false,
    canBack: false,
    canNext: false,
    targetVisible: false,
    targetX: 0,
    targetY: 0,
    targetW: 0,
    targetH: 0,
    cardX: 0,
    cardY: 0,
    cardW: 0,
    cardH: 0,
    cardSide: 'right',
  };
}

/**
 * Owns the guide's state and turns it into a {@link GuideView} per window.
 *
 * Feed it what happens in the app (`recordAction`, `recordEvent`, anchors,
 * the panel in use) and send it the events the components raise
 * (`handleEvent`). It never touches the DOM, so it runs in tests as is.
 */
export class GuideController {
  readonly manifest: GuideManifest;

  private readonly persistence?: GuidePersistence;
  private readonly messages: GuideMessages;
  private readonly scheduler: GuideScheduler;
  private readonly graceMs: number;
  private readonly refreshMs: number;

  private windows: WindowEntry[];
  private hosts = new Map<string, GuidePanelHost>();
  /** Layouts roles select by `layout_id`. */
  private roleLayouts = new Map<string, () => void>();
  /** The arrangement in place before the first role layout, for "show everything". */
  private layoutBeforeRole?: { snapshot: unknown };
  /** Every panel host as it was when practice started. */
  private practiceLayouts: [string, unknown][] = [];
  /** The window help, hub, checklist and first-run show in. */
  private surfaceWindow: string;
  /** The window whose event is being handled. */
  private eventWindow?: string;
  /** The panel last used in each window. */
  private windowPanels = new Map<string, string>();
  private checklistAfterTour = false;
  private anchorSerial = 0;
  private polling = false;
  private graceTimer: unknown;
  private refreshTimer: unknown;
  private practiceHook: PracticeHook = NOOP_PRACTICE_HOOK;
  private actions = new Map<string, () => void>();
  private actionCallback?: (actionId: string) => void;
  private roleLayoutCallback?: (roleId: string, layoutId: string) => void;
  private windowSizeProvider?: (windowId: string) => readonly [number, number];
  private windowSizes = new Map<string, readonly [number, number]>();
  private anchorRegistry = new AnchorRegistry();
  private state: GuideProgress;
  private locale: string;
  private defaultWindowId = DEFAULT_WINDOW_ID;
  private activePanelId = '';
  private firstRunOpen: boolean;
  private helpOpen = false;
  private hubOpen = false;
  private checklistOpen = false;
  private searchQuery = '';
  private practiceActive = false;
  private practiceBanner = '';
  private activeTour?: ActiveTour;
  private showMe?: { anchorId: string };
  private cardSize: readonly [number, number] = [DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT];
  private lastView!: GuideView;
  private lastJson = '';
  private listeners = new Set<() => void>();

  constructor(manifest: GuideManifest, options: GuideControllerOptions = {}) {
    this.manifest = manifest;
    if (options.store instanceof GuidePersistence) {
      this.persistence = options.store;
    } else if (options.store) {
      this.persistence = new GuidePersistence(options.store, options.namespace);
    }
    this.messages = { ...DEFAULT_MESSAGES, ...options.messages };
    this.scheduler = options.scheduler ?? {
      setTimeout: (callback, ms) => setTimeout(callback, ms),
      clearTimeout: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
    };
    this.graceMs = options.anchorGraceMs ?? 120;
    this.refreshMs = options.anchorRefreshMs ?? 500;

    let progress: GuideProgress | undefined;
    try {
      progress = this.persistence?.load();
    } catch {
      progress = undefined;
    }
    this.state = progress ?? emptyProgress();
    this.locale = options.locale ?? manifest.default_locale;
    this.firstRunOpen = !this.state.firstRunSeen;
    this.surfaceWindow = DEFAULT_WINDOW_ID;
    this.windows = [
      { windowId: DEFAULT_WINDOW_ID, sink: {}, view: undefined as unknown as GuideView, json: '' },
    ];
    this.publish();
  }

  // -------------------------------------------------------------------------
  // Reading.

  /** Subscribes to view changes in any window. Returns the unsubscribe function. */
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The latest view, with the surfaces as the window that shows them sees them. */
  view(): GuideView {
    return this.lastView;
  }

  /** The latest view as `windowId` shows it. The object is stable until it changes. */
  windowView(windowId: string): GuideView {
    return this.windows.find((entry) => entry.windowId === windowId)?.view ?? this.lastView;
  }

  /** A copy of the stored learning progress. */
  progress(): GuideProgress {
    return cloneProgress(this.state);
  }

  /** A copy of the anchor registry. */
  anchors(): AnchorRegistry {
    return this.anchorRegistry.clone();
  }

  /** The running tour's current step, if a tour is running. */
  activeTourStep(): { tourId: string; stepId: string; stepIndex: number } | undefined {
    const active = this.activeTour;
    const step = active && findTour(this.manifest, active.tourId)?.steps[active.stepIndex];
    if (!active || !step) return undefined;
    return { tourId: active.tourId, stepId: step.id, stepIndex: active.stepIndex };
  }

  isTourCompleted(tourId: string): boolean {
    return this.state.completedTours.has(tourId);
  }

  isChecklistCompleted(itemId: string): boolean {
    return this.state.completedChecklist.has(itemId);
  }

  isBeaconDismissed(beaconId: string): boolean {
    return this.state.dismissedBeacons.has(beaconId);
  }

  hasSeenEvent(eventId: string): boolean {
    return this.state.seenEvents.has(eventId);
  }

  isPracticeActive(): boolean {
    return this.practiceActive;
  }

  isActionBlocked(actionId: string): boolean {
    return this.practiceActive && this.practiceHook.isActionBlocked(actionId);
  }

  /** The attached windows, in the order they were attached. */
  windowIds(): string[] {
    return this.windows.map((entry) => entry.windowId);
  }

  /** Ids of the actions registered with {@link registerAction}. */
  actionIds(): Set<string> {
    return new Set(this.actions.keys());
  }

  /** Layout ids a role can select: registered ones and the default window's own. */
  layoutIds(): Set<string> {
    const ids = new Set(this.roleLayouts.keys());
    for (const id of this.hosts.get(this.defaultWindowId)?.layoutIds?.() ?? []) ids.add(id);
    return ids;
  }

  /** Panels of every attached panel host. */
  panelIds(): Set<string> {
    const ids = new Set<string>();
    for (const host of this.hosts.values()) for (const id of host.panelIds()) ids.add(id);
    return ids;
  }

  /**
   * The anchors a person can see now, clipped to the panels that show them.
   * Hidden tabs and anything scrolled out of its panel are left out.
   */
  visibleAnchors(): AnchorRect[] {
    const out: AnchorRect[] = [];
    for (const rect of this.anchorRegistry.all()) {
      const part = this.visiblePart(rect, this.panelOfAnchor(rect.anchorId));
      if (part) out.push(part);
    }
    return out;
  }

  /** The manifest's empty state for `kind`, in the current locale. */
  emptyState(kind: EmptyStateKind, panelId?: string): EmptyStateView {
    const spec = emptyStateSpec(this.manifest, kind, panelId);
    const locale = this.locale;
    return {
      kind,
      title: resolveText(spec.title, locale),
      description: resolveText(spec.description, locale),
      primaryLabel: resolveText(spec.primary_label, locale),
      primaryActionId: spec.primary_action_id ?? '',
      secondaryLabel: resolveText(spec.secondary_label, locale),
      secondaryActionId: spec.secondary_action_id ?? '',
      guideTopicId: spec.guide_topic_id ?? '',
    };
  }

  // -------------------------------------------------------------------------
  // Wiring.

  /**
   * Registers what runs for `actionId`. Actions run through {@link invoke}
   * are recorded for tours and checklists, and practice mode can stop them.
   * Returns the function that removes the registration.
   */
  registerAction(actionId: string, handler: () => void): () => void {
    this.actions.set(actionId, handler);
    return () => {
      if (this.actions.get(actionId) === handler) this.actions.delete(actionId);
    };
  }

  /** Fallback for actions that have no registered handler. It records nothing itself. */
  setActionCallback(callback: ((actionId: string) => void) | undefined): void {
    this.actionCallback = callback;
  }

  /** Called as `(roleId, layoutId)` when a role is selected. */
  setRoleLayoutCallback(callback: ((roleId: string, layoutId: string) => void) | undefined): void {
    this.roleLayoutCallback = callback;
  }

  setPracticeHook(hook: Partial<PracticeHook> | undefined): void {
    this.practiceHook = { ...NOOP_PRACTICE_HOOK, ...hook };
  }

  setWindowSizeProvider(
    provider: ((windowId: string) => readonly [number, number]) | undefined,
  ): void {
    this.windowSizeProvider = provider;
    this.publish();
  }

  /** Sets the size used to place the tour card in `windowId`. */
  setWindowSize(windowId: string, width: number, height: number): void {
    const previous = this.windowSizes.get(windowId);
    if (previous && previous[0] === width && previous[1] === height) return;
    this.windowSizes.set(windowId, [width, height]);
    this.publish();
  }

  /** Sets the size the tour card would like to have. */
  setCardSize(width: number, height: number): void {
    if (this.cardSize[0] === width && this.cardSize[1] === height) return;
    this.cardSize = [width, height];
    this.publish();
  }

  setLocale(locale: string): void {
    if (this.locale === locale) return;
    this.locale = locale;
    this.publish();
  }

  /** Renames the default window, where anchors are looked for first. */
  setDefaultWindowId(windowId: string): void {
    const old = this.defaultWindowId;
    this.defaultWindowId = windowId;
    if (this.surfaceWindow === old) this.surfaceWindow = windowId;
    for (const entry of this.windows) {
      if (entry.windowId === old) entry.windowId = windowId;
    }
    this.publish();
  }

  /**
   * Adds a window. Tours, beacons and the practice banner follow their
   * targets into it; help, hub and checklist open where they are asked for.
   */
  attachWindow(windowId: string, sink: GuideSink = {}): void {
    const existing = this.windows.find((entry) => entry.windowId === windowId);
    if (existing) {
      existing.sink = sink;
      existing.json = '';
    } else {
      this.windows.push({ windowId, sink, view: this.lastView, json: '' });
    }
    this.publish();
  }

  /**
   * Forgets a closed window: its anchors, panels and size. Anything shown in
   * it moves to the default window.
   */
  detachWindow(windowId: string): void {
    if (windowId === this.defaultWindowId) {
      const entry = this.windows.find((e) => e.windowId === windowId);
      if (entry) entry.sink = {};
    } else {
      this.windows = this.windows.filter((entry) => entry.windowId !== windowId);
    }
    this.hosts.delete(windowId);
    this.windowSizes.delete(windowId);
    this.windowPanels.delete(windowId);
    this.anchorRegistry.clearWindow(windowId);
    if (this.surfaceWindow === windowId) this.surfaceWindow = this.defaultWindowId;
    this.publish();
  }

  /**
   * Connects a window's panels. Tour steps bring their panel forward, targets
   * are clipped to the panel that shows them, role layouts apply to it and
   * practice restores its arrangement.
   */
  attachPanels(windowId: string, host: GuidePanelHost): void {
    this.hosts.set(windowId, host);
    this.publish();
  }

  detachPanels(windowId: string, host?: GuidePanelHost): void {
    if (host && this.hosts.get(windowId) !== host) return;
    this.hosts.delete(windowId);
    this.publish();
  }

  /** Registers what applies the layout a role's `layout_id` names. */
  addRoleLayout(layoutId: string, apply: () => void): () => void {
    this.roleLayouts.set(layoutId, apply);
    return () => {
      if (this.roleLayouts.get(layoutId) === apply) this.roleLayouts.delete(layoutId);
    };
  }

  /** Registers or updates an anchor reported by a window. */
  reportAnchor(rect: AnchorRect): void {
    this.anchorRegistry.markSeen(rect.windowId, rect.anchorId, this.anchorSerial);
    if (this.anchorRegistry.register(rect)) this.publish();
  }

  /** Removes an anchor whose control went away. */
  unmountAnchor(windowId: string, anchorId: string): void {
    if (!this.anchorRegistry.unmount(windowId, anchorId)) return;
    this.publish();
    // It may only be remounting; give it a moment before skipping its step.
    if (this.isShowing()) this.scheduleTargetCheck();
  }

  clearWindowAnchors(windowId: string): void {
    this.anchorRegistry.clearWindow(windowId);
    this.publish();
  }

  /**
   * Rebuilds the view. Call it when something the controller reads but is not
   * told about has changed, such as a panel becoming visible.
   */
  invalidate(): void {
    this.publish();
  }

  /** Stops timers and drops subscribers. The controller is not usable afterwards. */
  dispose(): void {
    if (this.graceTimer !== undefined) this.scheduler.clearTimeout(this.graceTimer);
    if (this.refreshTimer !== undefined) this.scheduler.clearTimeout(this.refreshTimer);
    this.graceTimer = undefined;
    this.refreshTimer = undefined;
    this.listeners.clear();
  }

  // -------------------------------------------------------------------------
  // What happened in the application.

  /**
   * Runs `actionId` for the person or for the guide: the registered handler
   * (then recorded), else the action callback, else the window's sink.
   * Returns `false` if practice mode stopped it or nothing could run it.
   */
  invoke(actionId: string): boolean {
    if (this.blockAction(actionId)) return false;
    const handler = this.actions.get(actionId);
    if (handler) {
      handler();
      this.recordAction(actionId);
      return true;
    }
    if (this.actionCallback) {
      this.actionCallback(actionId);
      return true;
    }
    const windowId = this.eventWindow ?? this.defaultWindowId;
    const entry = this.windows.find((e) => e.windowId === windowId) ?? this.windows[0];
    return entry?.sink.runAction?.(actionId) ?? false;
  }

  /** Same as {@link invoke}. */
  runAction(actionId: string): boolean {
    return this.invoke(actionId);
  }

  /**
   * Whether practice mode turns `actionId` off. When it does, the practice
   * banner says so, so a blocked control never looks broken.
   */
  blockAction(actionId: string): boolean {
    if (!this.isActionBlocked(actionId)) return false;
    this.practiceBanner = this.messages.blockedPracticeBanner;
    this.publish();
    return true;
  }

  /**
   * Records that the application ran `actionId`. Advances the running tour
   * (catching up if the person jumped ahead) and completes checklist items
   * waiting on the action.
   */
  recordAction(actionId: string): void {
    if (actionId.trim() === '') return;
    const before = this.targetKey();
    let changed = false;
    for (const item of this.manifest.checklist) {
      if (item.complete_on_action === actionId && !this.state.completedChecklist.has(item.id)) {
        this.state.completedChecklist.add(item.id);
        changed = true;
      }
    }
    const exitPractice = this.advanceTourForTrigger(actionId, undefined);
    if (changed) this.persist();
    this.publish();
    if (exitPractice) this.leavePractice(exitPractice);
    this.afterTargetChange(before);
  }

  /**
   * Records something that really happened in the application. Advances the
   * running tour, completes checklist items waiting on the event and hides
   * beacons whose `show_when_event_missing` names it.
   */
  recordEvent(eventId: string): void {
    if (eventId.trim() === '') return;
    const before = this.targetKey();
    // Only events the manifest names are kept, so an application event can
    // never put anything else into the stored progress.
    if (referencesEvent(this.manifest, eventId)) this.state.seenEvents.add(eventId);
    for (const item of this.manifest.checklist) {
      if (item.complete_on_event === eventId) this.state.completedChecklist.add(item.id);
    }
    const exitPractice = this.advanceTourForTrigger(undefined, eventId);
    this.persist();
    this.publish();
    if (exitPractice) this.leavePractice(exitPractice);
    this.afterTargetChange(before);
  }

  /**
   * Makes `panelId` the panel in use in `windowId`: help describes it and
   * "visit this panel" checklist items complete.
   */
  setActivePanel(windowId: string, panelId: string): void {
    this.activatePanel(windowId, panelId, true);
  }

  /**
   * Makes `panelId` the panel help describes because the pointer rests over
   * it. That is not a visit: no checklist item completes.
   */
  hoverPanel(windowId: string, panelId: string): void {
    this.activatePanel(windowId, panelId, false);
  }

  private activatePanel(windowId: string, panelId: string, visit: boolean): void {
    const current =
      this.activePanelId === panelId && this.windowPanels.get(windowId) === panelId;
    if (current && !visit) return;
    this.windowPanels.set(windowId, panelId);
    this.activePanelId = panelId;
    let changed = false;
    if (visit) {
      for (const item of this.manifest.checklist) {
        if (item.complete_on_panel === panelId && !this.state.completedChecklist.has(item.id)) {
          this.state.completedChecklist.add(item.id);
          changed = true;
        }
      }
    }
    if (changed) this.persist();
    if (changed || !current) this.publish();
  }

  /** Clears the stored progress and reopens the guide as on a first run. */
  resetGuide(): void {
    const practiceTour = this.practiceActive ? this.activeTour?.tourId : undefined;
    try {
      this.persistence?.reset();
    } catch {
      // Nothing stored to clear.
    }
    this.state = emptyProgress();
    this.activeTour = undefined;
    this.showMe = undefined;
    this.practiceActive = false;
    this.practiceBanner = '';
    this.searchQuery = '';
    this.helpOpen = false;
    this.hubOpen = false;
    this.checklistOpen = false;
    this.checklistAfterTour = false;
    this.firstRunOpen = true;
    this.publish();
    if (practiceTour) this.leavePractice(practiceTour);
  }

  // -------------------------------------------------------------------------
  // Events from the guide's own components.

  /** Handles an event raised in `windowId`. Surfaces open in the window that asks. */
  handleWindowEvent(windowId: string, kind: GuideEventKind, arg = ''): boolean {
    if (SURFACE_EVENTS.includes(kind) && this.surfaceWindow !== windowId) {
      this.surfaceWindow = windowId;
      if (kind === 'toggle-help') this.helpOpen = false;
      if (kind === 'toggle-hub') this.hubOpen = false;
      if (kind === 'toggle-checklist') this.checklistOpen = false;
    }
    const previous = this.eventWindow;
    this.eventWindow = windowId;
    try {
      return this.handleEvent(kind, arg);
    } finally {
      this.eventWindow = previous;
    }
  }

  /** Handles a guide event. Returns `false` when it could not be carried out. */
  handleEvent(kind: GuideEventKind, arg = ''): boolean {
    const before = this.targetKey();
    const handled = this.dispatch(kind, arg);
    this.afterTargetChange(before);
    return handled;
  }

  private dispatch(kind: GuideEventKind, arg: string): boolean {
    const m = this.manifest;
    switch (kind) {
      case 'open-help':
        this.chooseHelpPanel(arg);
        this.helpOpen = true;
        this.publish();
        this.recordEvent(EVENT_HELP_OPENED);
        return true;
      case 'close-help':
        this.helpOpen = false;
        this.publish();
        return true;
      case 'toggle-help':
        return this.helpOpen ? this.handleEvent('close-help') : this.handleEvent('open-help', arg);
      case 'record-action':
        this.recordAction(arg);
        return true;
      case 'record-event':
        this.recordEvent(arg);
        return true;
      case 'open-checklist-item': {
        const item = findChecklistItem(m, arg);
        if (!item) return false;
        if (item.tour_id !== undefined) return this.handleEvent('start-tour', item.tour_id);
        if (item.action_id !== undefined) return this.invoke(item.action_id);
        if (item.panel_id !== undefined) {
          const panel = item.panel_id;
          return [...this.hosts.values()].some(
            (host) => host.panelIds().includes(panel) && host.activatePanel(panel),
          );
        }
        return false;
      }
      case 'open-hub':
        this.hubOpen = true;
        this.publish();
        return true;
      case 'close-hub':
        this.hubOpen = false;
        this.publish();
        return true;
      case 'toggle-hub':
        this.hubOpen = !this.hubOpen;
        this.publish();
        return true;
      case 'open-checklist':
        this.checklistOpen = true;
        this.publish();
        return true;
      case 'close-checklist':
        this.checklistOpen = false;
        this.publish();
        return true;
      case 'toggle-checklist':
        this.checklistOpen = !this.checklistOpen;
        this.publish();
        return true;
      case 'open-first-run':
        this.firstRunOpen = true;
        this.publish();
        return true;
      case 'dismiss-first-run':
        this.firstRunOpen = false;
        this.state.firstRunSeen = true;
        this.checklistOpen = m.checklist.length > 0;
        this.persist();
        this.publish();
        return true;
      case 'first-run-start': {
        this.firstRunOpen = false;
        this.state.firstRunSeen = true;
        this.checklistOpen = m.checklist.length > 0;
        const roleId = arg !== '' ? arg : this.state.activeRoleId;
        const tourId = (roleId && findRole(m, roleId)?.welcome_tour_id) || m.tours[0]?.id;
        this.persist();
        this.publish();
        return tourId ? this.handleEvent('start-tour', tourId) : true;
      }
      case 'open-topic': {
        const topic = findTopic(m, arg);
        if (!topic) return false;
        if (topic.anchor_id !== undefined) return this.handleEvent('show-me', topic.anchor_id);
        if (topic.tour_id !== undefined) return this.handleEvent('start-tour', topic.tour_id);
        if (topic.action_id !== undefined) {
          this.invoke(topic.action_id);
          return true;
        }
        this.hubOpen = true;
        this.searchQuery = resolveText(topic.question, this.locale);
        this.publish();
        return true;
      }
      case 'select-role': {
        const role = findRole(m, arg);
        if (!role) return false;
        this.state.activeRoleId = arg;
        this.state.showEverything = false;
        this.state.firstRunSeen = true;
        this.persist();
        this.publish();
        this.applyRoleLayout(role.layout_id);
        this.roleLayoutCallback?.(arg, role.layout_id);
        return true;
      }
      case 'show-everything': {
        const value =
          arg === '' || arg === 'true' || arg === '1'
            ? true
            : arg === 'false' || arg === '0'
              ? false
              : !this.state.showEverything;
        this.state.showEverything = value;
        this.persist();
        this.publish();
        if (value && this.layoutBeforeRole) {
          const { snapshot } = this.layoutBeforeRole;
          this.layoutBeforeRole = undefined;
          this.hosts.get(this.defaultWindowId)?.restoreLayout?.(snapshot);
        }
        return true;
      }
      case 'start-tour': {
        const tour = findTour(m, arg);
        if (!tour) return false;
        // Every button that starts a lesson sends this, so a practice lesson
        // can never run against the person's real work.
        if (tour.practice_allowed) return this.handleEvent('start-practice', arg);
        const oldPractice = this.practiceActive ? this.activeTour?.tourId : undefined;
        this.practiceActive = false;
        this.practiceBanner = '';
        this.startTourInternal(arg, false);
        this.publish();
        if (oldPractice) this.leavePractice(oldPractice);
        return true;
      }
      case 'start-practice': {
        const tour = findTour(m, arg);
        if (!tour || !tour.practice_allowed) return false;
        // A lesson already being practised ends (and restores) first.
        if (this.practiceActive) this.handleEvent('exit-practice');
        try {
          if (this.practiceHook.enterSandbox(arg) === false) return false;
        } catch {
          return false;
        }
        this.practiceLayouts = [];
        for (const [windowId, host] of this.hosts) {
          if (host.captureLayout) this.practiceLayouts.push([windowId, host.captureLayout()]);
        }
        this.practiceActive = true;
        this.practiceBanner = this.messages.practiceBanner;
        this.startTourInternal(arg, true);
        this.publish();
        const started = this.activeTour !== undefined;
        if (!started) this.leavePractice(arg);
        return started;
      }
      case 'exit-practice': {
        const wasPractice = this.practiceActive;
        const tourId = this.activeTour?.tourId;
        this.practiceActive = false;
        this.practiceBanner = '';
        if (wasPractice) this.activeTour = undefined;
        this.publish();
        if (wasPractice && tourId) this.leavePractice(tourId);
        return true;
      }
      case 'tour-next': {
        if (this.showMe) {
          this.showMe = undefined;
          this.publish();
          return true;
        }
        const exit = this.tourNext();
        this.publish();
        if (exit) this.leavePractice(exit);
        return true;
      }
      case 'tour-back':
        this.tourBack();
        this.publish();
        return true;
      case 'tour-skip': {
        const exit = this.tourSkip();
        this.publish();
        if (exit) this.leavePractice(exit);
        return true;
      }
      case 'tour-cancel': {
        const practiceTour = this.practiceActive ? this.activeTour?.tourId : undefined;
        this.activeTour = undefined;
        this.showMe = undefined;
        this.practiceActive = false;
        this.practiceBanner = '';
        this.publish();
        if (practiceTour) this.leavePractice(practiceTour);
        return true;
      }
      case 'tour-check-confirm': {
        const exit = this.tourCheckConfirm();
        this.publish();
        if (exit) this.leavePractice(exit);
        return true;
      }
      case 'run-action':
        this.invoke(arg);
        return true;
      case 'show-me': {
        const panel = this.panelOfAnchor(arg);
        const mounted = this.anchorRegistry.findPreferred(arg, this.defaultWindowId);
        if (!mounted && !(panel && this.panelCanBeRevealed(panel))) return false;
        // Pointing at something else ends a lesson, and its sandbox.
        if (this.practiceActive) this.handleEvent('exit-practice');
        this.activeTour = undefined;
        this.helpOpen = false;
        this.hubOpen = false;
        this.showMe = { anchorId: arg };
        this.publish();
        return true;
      }
      case 'complete-checklist': {
        const item = findChecklistItem(m, arg);
        if (!item) return false;
        // A milestone that waits for an event cannot be ticked by hand.
        if (
          item.complete_on_event !== undefined &&
          !this.state.seenEvents.has(item.complete_on_event)
        ) {
          return false;
        }
        if (!this.state.completedChecklist.has(arg)) {
          this.state.completedChecklist.add(arg);
          this.persist();
        }
        this.publish();
        return true;
      }
      case 'dismiss-beacon':
        if (!findBeacon(m, arg)) return false;
        if (!this.state.dismissedBeacons.has(arg)) {
          this.state.dismissedBeacons.add(arg);
          this.persist();
        }
        this.publish();
        return true;
      case 'beacon-action': {
        const beacon = findBeacon(m, arg);
        if (!beacon) return false;
        if (beacon.action_id !== undefined) this.invoke(beacon.action_id);
        else if (beacon.tour_id !== undefined) return this.handleEvent('start-tour', beacon.tour_id);
        return true;
      }
      case 'search-changed':
        // Privacy invariant: the query lives in memory only and is never stored.
        this.searchQuery = arg;
        this.publish();
        return true;
      case 'reset-guide':
        this.resetGuide();
        return true;
      case 'set-active-panel':
        this.setActivePanel(this.eventWindow ?? this.defaultWindowId, arg);
        return true;
      case 'hover-panel':
        this.hoverPanel(this.eventWindow ?? this.defaultWindowId, arg);
        return true;
      default:
        return false;
    }
  }

  // -------------------------------------------------------------------------
  // Anchors and targets.

  /**
   * Asks mounted anchors to report again and drops the ones that do not.
   * Does nothing in a window whose sink cannot ask its anchors.
   */
  refreshAnchors(): void {
    if (this.pollAnchors()) this.settleTarget();
  }

  private pollAnchors(): boolean {
    if (this.polling) return false;
    this.polling = true;
    let asked: string[];
    const serial = (this.anchorSerial += 1);
    try {
      asked = this.windows
        .filter((entry) => entry.sink.refreshAnchors?.(serial) === true)
        .map((entry) => entry.windowId);
    } finally {
      this.polling = false;
    }
    for (const windowId of asked) this.anchorRegistry.dropUnseen(windowId, serial);
    return asked.length > 0;
  }

  /** Moves on if the current target is gone, and keeps watching while one shows. */
  private settleTarget(): void {
    const before = this.targetKey();
    // A control that is (re)mounting gets its moment first.
    const exit = this.graceTimer === undefined ? this.skipMissingTarget() : undefined;
    this.publish();
    if (exit) this.leavePractice(exit);
    const after = this.targetKey();
    if (after !== undefined && after !== before && this.revealTargetPanel()) {
      this.scheduleTargetCheck();
    }
    this.scheduleRefresh();
  }

  private scheduleTargetCheck(): void {
    if (this.graceTimer !== undefined) return;
    this.graceTimer = this.scheduler.setTimeout(() => {
      this.graceTimer = undefined;
      this.pollAnchors();
      this.settleTarget();
    }, this.graceMs);
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== undefined || this.refreshMs <= 0 || !this.isShowing()) return;
    this.refreshTimer = this.scheduler.setTimeout(() => {
      this.refreshTimer = undefined;
      if (this.isShowing()) this.refreshAnchors();
    }, this.refreshMs);
  }

  private isShowing(): boolean {
    return this.activeTour !== undefined || this.showMe !== undefined;
  }

  private afterTargetChange(before: string | undefined): void {
    const after = this.targetKey();
    if (after !== undefined && after !== before) this.followTarget();
  }

  /** Brings the target's panel forward and re-checks which anchors are mounted. */
  private followTarget(): void {
    if (this.revealTargetPanel()) this.scheduleTargetCheck();
    else this.refreshAnchors();
  }

  /** Brings a hidden panel that holds the target forward. Returns whether it did. */
  private revealTargetPanel(): boolean {
    const panel = this.targetPanel();
    if (!panel) return false;
    for (const host of this.hosts.values()) {
      if (!host.panelIds().includes(panel)) continue;
      if (host.panelRect(panel) !== null) return false;
      if (!host.activatePanel(panel)) return false;
      this.publish();
      return true;
    }
    return false;
  }

  /** Identifies what the spotlight points at, to notice when it moves on. */
  private targetKey(): string | undefined {
    if (this.showMe) return `show-me/${this.showMe.anchorId}`;
    if (this.activeTour) return `tour/${this.activeTour.tourId}/${this.activeTour.stepIndex}`;
    return undefined;
  }

  private activeStep(): TourStepSpec | undefined {
    const active = this.activeTour;
    return active && findTour(this.manifest, active.tourId)?.steps[active.stepIndex];
  }

  /** The panel that holds the spotlight's target, as the manifest places it. */
  private targetPanel(): string | undefined {
    if (this.showMe) return this.panelOfAnchor(this.showMe.anchorId);
    return this.activeStep()?.panel_id;
  }

  private panelOfAnchor(anchorId: string): string | undefined {
    for (const tour of this.manifest.tours) {
      for (const step of tour.steps) {
        if (step.anchor_id === anchorId && step.panel_id !== undefined) return step.panel_id;
      }
    }
    return this.manifest.beacons.find((b) => b.anchor_id === anchorId && b.panel_id !== undefined)
      ?.panel_id;
  }

  /**
   * The part of `rect` a person can see: clipped to the panel that shows it.
   * Undefined when the panel is hidden or the control is scrolled out of it.
   */
  private visiblePart(rect: AnchorRect, panelId: string | undefined): AnchorRect | undefined {
    if (!isRenderable(rect)) return undefined;
    const host = this.hosts.get(rect.windowId);
    if (!panelId || !host || !host.panelIds().includes(panelId)) return rect;
    const area = host.panelRect(panelId);
    if (!area) return undefined;
    const left = Math.max(rect.x, area.x);
    const top = Math.max(rect.y, area.y);
    const right = Math.min(rect.x + rect.width, area.x + area.w);
    const bottom = Math.min(rect.y + rect.height, area.y + area.h);
    // A sliver is not something to point at.
    if (
      right - left < Math.min(MIN_VISIBLE_TARGET, rect.width) ||
      bottom - top < Math.min(MIN_VISIBLE_TARGET, rect.height)
    ) {
      return undefined;
    }
    return { ...rect, x: left, y: top, width: right - left, height: bottom - top };
  }

  /** The anchor as it can be seen now, in whichever window shows it. */
  private findTarget(anchorId: string, panelId: string | undefined): AnchorRect | undefined {
    const inDefault = this.anchorRegistry.get(this.defaultWindowId, anchorId);
    const part = inDefault && this.visiblePart(inDefault, panelId);
    if (part) return part;
    for (const rect of this.anchorRegistry.all()) {
      if (rect.anchorId !== anchorId) continue;
      const visible = this.visiblePart(rect, panelId);
      if (visible) return visible;
    }
    return undefined;
  }

  /** Whether some window owns `panelId` but is not showing it. */
  private panelCanBeRevealed(panelId: string): boolean {
    for (const host of this.hosts.values()) {
      if (host.panelIds().includes(panelId) && host.panelRect(panelId) === null) return true;
    }
    return false;
  }

  /** Moves on when the current step's control has gone away. */
  private skipMissingTarget(): string | undefined {
    if (this.showMe) {
      const id = this.showMe.anchorId;
      const panel = this.panelOfAnchor(id);
      if (!this.anchorRegistry.findAny(id) && !(panel && this.panelCanBeRevealed(panel))) {
        this.showMe = undefined;
      }
      return undefined;
    }
    const step = this.activeStep();
    if (!step || this.isStepMountable(step)) return undefined;
    return this.tourSkip();
  }

  /**
   * Help describes `requested` when it names a panel, else the panel last
   * used in the window help opens in, else the first panel that window shows.
   */
  private chooseHelpPanel(requested: string): void {
    const windowId = this.eventWindow ?? this.defaultWindowId;
    let panel: string | undefined;
    if (findPanel(this.manifest, requested)) {
      panel = requested;
    } else {
      const used = this.windowPanels.get(windowId);
      const host = this.hosts.get(windowId);
      if (host) {
        const shown = host.panelIds().filter((id) => host.panelRect(id) !== null);
        panel = used !== undefined && shown.includes(used) ? used : shown[0];
      }
      panel ??= used;
    }
    if (panel !== undefined) this.activePanelId = panel;
  }

  private windowSizeFor(windowId: string): readonly [number, number] {
    const provided = this.windowSizeProvider?.(windowId);
    if (provided && provided[0] > 0 && provided[1] > 0) return provided;
    return this.windowSizes.get(windowId) ?? DEFAULT_WINDOW_SIZE;
  }

  private isStepMountable(step: TourStepSpec): boolean {
    if (!step.skip_if_unmounted || step.anchor_id === undefined) return true;
    if (this.findTarget(step.anchor_id, step.panel_id)) return true;
    // Its panel is hidden: bringing it forward may well mount the control.
    return step.panel_id !== undefined && this.panelCanBeRevealed(step.panel_id);
  }

  private findNextMountable(tourId: string, startIndex: number): number | undefined {
    const steps = findTour(this.manifest, tourId)?.steps ?? [];
    for (let index = startIndex; index < steps.length; index += 1) {
      if (this.isStepMountable(steps[index]!)) return index;
    }
    return undefined;
  }

  private findPrevMountable(tourId: string, beforeIndex: number): number | undefined {
    const steps = findTour(this.manifest, tourId)?.steps ?? [];
    for (let index = beforeIndex - 1; index >= 0; index -= 1) {
      if (this.isStepMountable(steps[index]!)) return index;
    }
    return undefined;
  }

  // -------------------------------------------------------------------------
  // Tours and practice.

  private startTourInternal(tourId: string, practice: boolean): void {
    this.showMe = undefined;
    this.firstRunOpen = false;
    this.helpOpen = false;
    this.hubOpen = false;
    // The checklist card would sit over the lesson; it comes back after.
    this.checklistAfterTour ||= this.checklistOpen;
    this.checklistOpen = false;

    const first = this.findNextMountable(tourId, 0);
    if (first !== undefined) {
      this.activeTour = {
        tourId,
        stepIndex: first,
        practice,
        completedSteps: new Set(),
        skippedRequiredSteps: new Set(),
      };
    } else {
      // No step has a control to point at; there is nothing to show.
      this.activeTour = undefined;
      if (practice) {
        this.practiceActive = false;
        this.practiceBanner = '';
      }
    }
  }

  /** Ends practice: the application discards its changes, then panels return. */
  private leavePractice(tourId: string): void {
    const saved = this.practiceLayouts;
    this.practiceLayouts = [];
    this.practiceHook.exitSandboxDiscard(tourId);
    for (const [windowId, snapshot] of saved) {
      this.hosts.get(windowId)?.restoreLayout?.(snapshot);
    }
  }

  private finishActiveTour(): string | undefined {
    const active = this.activeTour;
    if (!active) return undefined;
    this.activeTour = undefined;
    let practiceExit: string | undefined;
    if (active.practice) {
      this.practiceActive = false;
      this.practiceBanner = '';
      practiceExit = active.tourId;
    }
    if (active.skippedRequiredSteps.size === 0) {
      this.state.completedTours.add(active.tourId);
      this.persist();
    }
    return practiceExit;
  }

  private advanceFrom(index: number): string | undefined {
    const active = this.activeTour;
    if (!active) return undefined;
    const next = this.findNextMountable(active.tourId, index + 1);
    if (next === undefined) return this.finishActiveTour();
    active.stepIndex = next;
    return undefined;
  }

  private tourNext(): string | undefined {
    const active = this.activeTour;
    const step = this.activeStep();
    if (!active || !step) return undefined;
    const index = active.stepIndex;
    const done = active.completedSteps.has(index);
    // A check step needs its confirmation, or Skip.
    if (step.kind === 'check' && !done) return undefined;
    if (step.kind === 'info') active.completedSteps.add(index);
    // Stepping past an action step with Next is not doing it.
    else if (!done) active.skippedRequiredSteps.add(index);
    return this.advanceFrom(index);
  }

  private tourBack(): void {
    const active = this.activeTour;
    if (!active) return;
    const previous = this.findPrevMountable(active.tourId, active.stepIndex);
    if (previous !== undefined) active.stepIndex = previous;
  }

  private tourSkip(): string | undefined {
    const active = this.activeTour;
    const step = this.activeStep();
    if (!active || !step) return undefined;
    const index = active.stepIndex;
    if (step.kind !== 'info' && !active.completedSteps.has(index)) {
      active.skippedRequiredSteps.add(index);
    }
    return this.advanceFrom(index);
  }

  private tourCheckConfirm(): string | undefined {
    const active = this.activeTour;
    const step = this.activeStep();
    if (!active || !step || step.kind !== 'check') return undefined;
    const index = active.stepIndex;
    active.completedSteps.add(index);
    active.skippedRequiredSteps.delete(index);
    return this.advanceFrom(index);
  }

  /**
   * Advances the running tour when the action or event matches the current
   * step, or a later one: a person who jumps ahead is caught up with.
   */
  private advanceTourForTrigger(
    actionId: string | undefined,
    eventId: string | undefined,
  ): string | undefined {
    const active = this.activeTour;
    const steps = active && findTour(this.manifest, active.tourId)?.steps;
    if (!active || !steps) return undefined;
    const current = active.stepIndex;
    let matched: number | undefined;
    for (let index = current; index < steps.length; index += 1) {
      const step = steps[index]!;
      const actionMatch = actionId !== undefined && step.advance_on_action === actionId;
      const eventMatch =
        eventId !== undefined &&
        (step.advance_on_event === eventId || step.expected_event === eventId);
      if (actionMatch || eventMatch) {
        matched = index;
        break;
      }
    }
    if (matched === undefined) return undefined;
    for (let index = current; index <= matched; index += 1) {
      active.completedSteps.add(index);
      active.skippedRequiredSteps.delete(index);
    }
    return this.advanceFrom(matched);
  }

  /** Applies the layout a role names: the window's own, else the registered one. */
  private applyRoleLayout(layoutId: string): void {
    const host = this.hosts.get(this.defaultWindowId);
    const hostHas = host?.applyLayout !== undefined && (host.layoutIds?.() ?? []).includes(layoutId);
    const registered = this.roleLayouts.get(layoutId);
    if (!hostHas && !registered) return;
    if (!this.layoutBeforeRole && host?.captureLayout) {
      this.layoutBeforeRole = { snapshot: host.captureLayout() };
    }
    if (hostHas) host!.applyLayout!(layoutId);
    else registered!();
  }

  // -------------------------------------------------------------------------
  // View.

  private persist(): void {
    try {
      this.persistence?.save(this.state);
    } catch {
      // Progress is not remembered; the guide carries on.
    }
  }

  private buildSpotlight(): GuideSpotlightView {
    const locale = this.locale;

    if (this.showMe) {
      const { anchorId } = this.showMe;
      const rect = this.findTarget(anchorId, this.panelOfAnchor(anchorId));
      if (!rect) return inactiveSpotlight();
      const [winW, winH] = this.windowSizeFor(rect.windowId);
      const placed = placeCard(winW, winH, anchorBounds(rect), this.cardSize, DEFAULT_MARGIN, DEFAULT_GAP);
      return {
        ...inactiveSpotlight(),
        active: true,
        windowId: rect.windowId,
        tourTitle: this.messages.showMeTitle,
        stepId: anchorId,
        stepCount: 1,
        title: rect.label.trim() === '' ? anchorId : rect.label,
        body: this.messages.showMeBody(rect.windowId, this.windows.length > 1),
        practiceActive: this.practiceActive,
        canNext: true,
        targetVisible: true,
        targetX: rect.x,
        targetY: rect.y,
        targetW: rect.width,
        targetH: rect.height,
        cardX: placed.x,
        cardY: placed.y,
        cardW: placed.w,
        cardH: placed.h,
        cardSide: placed.side,
      };
    }

    const active = this.activeTour;
    const tour = active && findTour(this.manifest, active.tourId);
    const step = tour?.steps[active!.stepIndex];
    if (!active || !tour || !step) return inactiveSpotlight();

    const anchor =
      step.anchor_id === undefined ? undefined : this.findTarget(step.anchor_id, step.panel_id);
    const windowId = anchor?.windowId ?? this.defaultWindowId;
    const [winW, winH] = this.windowSizeFor(windowId);
    const placed = anchor
      ? placeCard(winW, winH, anchorBounds(anchor), this.cardSize, DEFAULT_MARGIN, DEFAULT_GAP)
      : centerCard(winW, winH, this.cardSize, DEFAULT_MARGIN);

    return {
      active: true,
      windowId,
      tourId: tour.id,
      tourTitle: resolveText(tour.title, locale),
      stepId: step.id,
      stepIndex: active.stepIndex,
      stepCount: tour.steps.length,
      kind: step.kind,
      title: resolveText(step.title, locale),
      body: resolveText(step.body, locale),
      prompt: resolveText(step.action_prompt, locale),
      checkPrompt: resolveText(step.check_prompt, locale),
      practiceActive: active.practice,
      canBack: this.findPrevMountable(active.tourId, active.stepIndex) !== undefined,
      canNext: step.kind !== 'check' || active.completedSteps.has(active.stepIndex),
      targetVisible: anchor !== undefined,
      targetX: anchor?.x ?? 0,
      targetY: anchor?.y ?? 0,
      targetW: anchor?.width ?? 0,
      targetH: anchor?.height ?? 0,
      cardX: placed.x,
      cardY: placed.y,
      cardW: placed.w,
      cardH: placed.h,
      cardSide: placed.side,
    };
  }

  private buildBeacons(): GuideBeaconView[] {
    const locale = this.locale;
    const out: GuideBeaconView[] = [];
    for (const beacon of this.manifest.beacons) {
      if (this.state.dismissedBeacons.has(beacon.id)) continue;
      if (!matchesRole(beacon.role_ids, this.state.activeRoleId, this.state.showEverything)) continue;
      if (
        beacon.show_when_event_missing !== undefined &&
        this.state.seenEvents.has(beacon.show_when_event_missing)
      ) {
        continue;
      }
      const rect = this.findTarget(beacon.anchor_id, beacon.panel_id);
      if (!rect) continue;
      out.push({
        id: beacon.id,
        anchorId: beacon.anchor_id,
        windowId: rect.windowId,
        title: resolveText(beacon.title, locale),
        body: resolveText(beacon.body, locale),
        actionLabel: resolveText(beacon.action_label, locale),
        actionId: beacon.action_id ?? '',
        tourId: beacon.tour_id ?? '',
        x: rect.x,
        y: rect.y,
        w: rect.width,
        h: rect.height,
      });
    }
    return out;
  }

  private buildView(): GuideView {
    const m = this.manifest;
    const locale = this.locale;
    const activeRole = this.state.activeRoleId;
    const showAll = this.state.showEverything;
    const present = <T>(value: T | undefined): value is T => value !== undefined;

    const shortcut = (s: ShortcutSpec): GuideShortcutView => ({
      keys: s.keys,
      description: resolveText(s.description, locale),
    });
    const tourSummary = (t: TourSpec): GuideTourSummary => ({
      id: t.id,
      title: resolveText(t.title, locale),
      description: resolveText(t.description, locale),
      stepCount: t.steps.length,
      completed: this.state.completedTours.has(t.id),
      practice: t.practice_allowed,
    });
    const checklistItem = (c: ChecklistItemSpec): GuideChecklistItemView => ({
      id: c.id,
      title: resolveText(c.title, locale),
      summary: resolveText(c.summary, locale),
      completed: this.state.completedChecklist.has(c.id),
      tourId: c.tour_id ?? '',
      actionId: c.action_id ?? '',
      panelId: c.panel_id ?? '',
      kind: c.kind,
      manual:
        c.complete_on_action === undefined &&
        c.complete_on_event === undefined &&
        c.complete_on_panel === undefined,
    });
    const topicItem = (t: TopicSpec): GuideTopicItemView => ({
      id: t.id,
      question: resolveText(t.question, locale),
      answer: resolveText(t.answer, locale),
      tourId: t.tour_id ?? '',
      anchorId: t.anchor_id ?? '',
      actionId: t.action_id ?? '',
      terms: t.terms.join(', '),
    });

    const panel = findPanel(m, this.activePanelId);
    const query = this.searchQuery.trim();
    const results = query === '' ? undefined : searchManifest(m, query, locale, activeRole);

    const checklist = results
      ? results.checklistIds.map((id) => findChecklistItem(m, id)).filter(present).map(checklistItem)
      : m.checklist.filter((c) => matchesRole(c.role_ids, activeRole, showAll)).map(checklistItem);
    const tours = results
      ? results.tourIds.map((id) => findTour(m, id)).filter(present).map(tourSummary)
      : m.tours.filter((t) => matchesRole(t.role_ids, activeRole, showAll)).map(tourSummary);
    const topics = results
      ? results.topicIds.map((id) => findTopic(m, id)).filter(present).map(topicItem)
      : m.topics.filter((t) => matchesRole(t.role_ids, activeRole, showAll)).map(topicItem);

    return {
      locale,
      activePanelId: this.activePanelId,
      activeRoleId: activeRole ?? '',
      activeRoleLabel: resolveText(activeRole ? findRole(m, activeRole)?.label : undefined, locale),
      practiceActive: this.practiceActive,
      practiceBanner: this.practiceBanner,
      showEverything: showAll,
      firstRunOpen: this.firstRunOpen,
      helpOpen: this.helpOpen,
      hubOpen: this.hubOpen,
      checklistOpen: this.checklistOpen,
      roles: m.roles.map((r) => ({
        id: r.id,
        label: resolveText(r.label, locale),
        description: resolveText(r.description, locale),
        layoutId: r.layout_id,
      })),
      welcomeTitle: resolveText(m.welcome.title, locale),
      welcomeBody: resolveText(m.welcome.body, locale),
      helpTitle: panel ? resolveText(panel.title, locale) : '',
      helpPurpose: panel ? resolveText(panel.purpose, locale) : '',
      helpTasks: (panel?.common_tasks ?? []).map((t) => ({
        label: resolveText(t.label, locale),
        actionId: t.action_id ?? '',
        tourId: t.tour_id ?? '',
        anchorId: t.anchor_id ?? '',
      })),
      panelShortcuts: (panel?.shortcuts ?? []).map(shortcut),
      globalShortcuts: m.global_shortcuts.map(shortcut),
      helpTours: (panel?.tour_ids ?? [])
        .map((id) => findTour(m, id))
        .filter(present)
        .map(tourSummary),
      searchQuery: this.searchQuery,
      checklist,
      checklistDone: checklist.filter((c) => c.completed).length,
      checklistTotal: checklist.length,
      tours,
      topics,
      spotlight: this.buildSpotlight(),
      beacons: this.buildBeacons(),
    };
  }

  private publish(): void {
    if (!this.activeTour && this.checklistAfterTour) {
      this.checklistAfterTour = false;
      this.checklistOpen = true;
    }
    const view = this.buildView();
    const json = JSON.stringify(view);
    let changed = false;
    if (json !== this.lastJson) {
      this.lastView = view;
      this.lastJson = json;
      changed = true;
    }
    for (const entry of this.windows) {
      const onSurface = entry.windowId === this.surfaceWindow;
      const shown = onSurface
        ? this.lastView
        : { ...view, firstRunOpen: false, helpOpen: false, hubOpen: false, checklistOpen: false };
      const shownJson = onSurface ? this.lastJson : JSON.stringify(shown);
      if (shownJson === entry.json) continue;
      entry.view = shown;
      entry.json = shownJson;
      changed = true;
      entry.sink.publish?.(shown);
    }
    if (changed) for (const listener of [...this.listeners]) listener();
  }
}

