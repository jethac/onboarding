// The engine, checked against the behaviour of Forge's Guide Kit tests.

import { describe, expect, it, vi } from 'vitest';
import {
  AnchorRegistry,
  DEFAULT_CARD_HEIGHT,
  DEFAULT_CARD_WIDTH,
  EMPTY_STATE_KINDS,
  GUIDE_PREF_KEYS,
  GUIDE_PREF_NAMESPACE,
  GUIDE_PREF_VERSION,
  GuideController,
  MIN_SHELL_HEIGHT,
  MIN_SHELL_WIDTH,
  ManifestLoadError,
  MemoryGuideStore,
  centerCard,
  checkCoverage,
  coverageEnvFromLive,
  formatCoverageError,
  createGuide,
  loadGuideProgress,
  localStorageGuideStore,
  parseManifest,
  placeCard,
  rectsIntersect,
  resetGuideProgress,
  resolveText,
  runTourHeadless,
  saveGuideProgress,
  searchManifest,
  validateManifest,
  type GuidePanelHost,
  type PracticeHook,
  type Rect,
  type TourSimEnv,
} from '../src/core';
import schema from '../schema/guide-manifest.schema.json';
import { anchor, sampleEnv, sampleManifest, sampleManifestInput } from './fixtures';

function loadErrors(run: () => unknown): ManifestLoadError {
  try {
    run();
  } catch (error) {
    if (error instanceof ManifestLoadError) return error;
    throw error;
  }
  throw new Error('expected the manifest to be rejected');
}

describe('manifest', () => {
  it('ships the Forge schema as valid draft 2020-12 JSON', () => {
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.required).toEqual(
      expect.arrayContaining([
        'schema_version',
        'app_id',
        'app_name',
        'default_locale',
        'welcome',
        'roles',
        'global_shortcuts',
        'panels',
        'checklist',
        'tours',
        'topics',
        'beacons',
        'empty_states',
      ]),
    );
    for (const def of ['localizedText', 'tourSpec', 'tourStepSpec', 'beaconSpec', 'emptyStates']) {
      expect(schema.$defs).toHaveProperty(def);
    }
  });

  it('round-trips through JSON and fills defaults', () => {
    const manifest = sampleManifest();
    expect(parseManifest(JSON.stringify(manifest))).toEqual(manifest);
    expect(manifest.tours[0]!.steps[0]!.skip_if_unmounted).toBe(true);
    expect(manifest.tours[0]!.steps[2]!.terms).toEqual([]);
    expect(manifest.panels[1]!.common_tasks).toEqual([]);
    expect(manifest.checklist[2]!.role_ids).toEqual([]);
    expect(manifest.beacons[0]!.role_ids).toEqual([]);
    expect(validateManifest(manifest)).toEqual([]);
  });

  it('validates strictly', () => {
    const wrongVersion = { ...sampleManifest(), schema_version: 99 };
    expect(validateManifest(wrongVersion)).not.toEqual([]);

    const dup = sampleManifest();
    dup.roles.push(dup.roles[0]!);
    dup.welcome.default_role_id = 'nope';
    const dupErrors = validateManifest(dup);
    expect(dupErrors.some((e) => e.message.includes('duplicate id'))).toBe(true);
    expect(dupErrors.some((e) => e.path === 'welcome.default_role_id')).toBe(true);

    const steps = sampleManifest();
    delete steps.tours[0]!.steps[1]!.advance_on_action;
    delete steps.tours[0]!.steps[1]!.advance_on_event;
    delete steps.tours[0]!.steps[3]!.check_prompt;
    const stepErrors = validateManifest(steps);
    expect(stepErrors.some((e) => e.message.includes('advance_on_action'))).toBe(true);
    expect(stepErrors.some((e) => e.message.includes('check_prompt'))).toBe(true);

    const empty = sampleManifest();
    delete empty.empty_states.no_data_yet.primary_label;
    empty.empty_states.no_data_yet.guide_topic_id = 'missing-topic';
    const emptyErrors = validateManifest(empty);
    expect(emptyErrors.some((e) => e.message.includes('primary_label'))).toBe(true);
    expect(emptyErrors.some((e) => e.message.includes('missing-topic'))).toBe(true);
  });

  it('rejects unknown fields, wrong types, missing fields and bad JSON', () => {
    const unknown = loadErrors(() => parseManifest({ ...sampleManifestInput(), unexpected: 1 }));
    expect(unknown.reason).toBe('structure');
    expect(unknown.errors[0]).toEqual({ path: 'unexpected', message: "unknown field 'unexpected'" });

    const nested = sampleManifestInput() as unknown as { tours: { steps: object[] }[] };
    nested.tours[0]!.steps[0] = { ...nested.tours[0]!.steps[0], colour: 'red', kind: 'video' };
    const nestedErrors = loadErrors(() => parseManifest(nested)).errors.map((e) => e.path);
    expect(nestedErrors).toContain('tours[0].steps[0].colour');
    expect(nestedErrors).toContain('tours[0].steps[0].kind');

    const { roles: _roles, ...withoutRoles } = sampleManifestInput();
    expect(loadErrors(() => parseManifest(withoutRoles)).errors[0]?.path).toBe('roles');

    expect(loadErrors(() => parseManifest('{ not json')).reason).toBe('json');
    expect(loadErrors(() => parseManifest({ ...sampleManifestInput(), schema_version: 2 })).reason).toBe(
      'validation',
    );
  });

  it('resolves localized text through the fallback chain', () => {
    const text = { en: 'Canvas', fr: 'Canevas', 'de-AT': 'Leinwand' };
    expect(resolveText(text, 'de-AT')).toBe('Leinwand');
    expect(resolveText(text, 'fr-CA')).toBe('Canevas');
    expect(resolveText(text, 'fr_CA')).toBe('Canevas');
    expect(resolveText(text, 'es')).toBe('Canvas');
    expect(resolveText({ ja: 'キャンバス' }, 'es')).toBe('キャンバス');
    expect(resolveText({}, 'en')).toBe('');
    expect(resolveText(undefined, 'en')).toBe('');
  });
});

describe('anchor registry', () => {
  it('tracks anchors across windows', () => {
    const reg = new AnchorRegistry();
    reg.register(anchor('main', 'btn-add', 10, 20, 80, 30, 'Add'));
    reg.register(anchor('main', 'hidden', 10, 20, 80, 30, 'Hidden'));
    reg.register({ ...anchor('main', 'hidden', 10, 20, 80, 30, 'Hidden'), visible: false });
    reg.register(anchor('aux', 'btn-export', 50, 60, 90, 32, 'Export'));
    reg.register(anchor('aux', 'unnamed', 10, 10, 40, 40, ''));

    expect(reg.size).toBe(4);
    expect(reg.get('aux', 'btn-export')?.x).toBe(50);
    expect(reg.findAny('btn-export')?.windowId).toBe('aux');
    expect(reg.findPreferred('btn-export', 'main')?.windowId).toBe('aux');
    expect(reg.visibleNamedAnchors().map((a) => a.anchorId).sort()).toEqual(['btn-add', 'btn-export']);

    expect(reg.register(anchor('main', 'btn-add', 10, 20, 80, 30, 'Add'))).toBe(false);
    reg.unmount('main', 'btn-add');
    expect(reg.get('main', 'btn-add')).toBeUndefined();
    reg.clearWindow('aux');
    expect(reg.allInWindow('aux')).toEqual([]);
    expect(reg.size).toBe(1);
  });
});

describe('placement', () => {
  it('never covers the subject at supported sizes', () => {
    const windows: [number, number][] = [
      [1280, 800],
      [MIN_SHELL_WIDTH, MIN_SHELL_HEIGHT],
      [800, 600],
    ];
    const targets: Rect[] = [
      { x: 20, y: 20, w: 120, h: 36 },
      { x: 680, y: 20, w: 100, h: 36 },
      { x: 20, y: 480, w: 160, h: 40 },
      { x: 660, y: 470, w: 120, h: 40 },
      { x: 220, y: 120, w: 380, h: 280 },
      { x: 180, y: 40, w: 480, h: 450 },
    ];
    for (const [winW, winH] of windows) {
      for (const target of targets) {
        const placed = placeCard(winW, winH, target);
        expect(placed.overlapsTarget).toBe(false);
        expect(rectsIntersect(placed, target)).toBe(false);
        expect(placed.x).toBeGreaterThanOrEqual(0);
        expect(placed.y).toBeGreaterThanOrEqual(0);
        expect(placed.x + placed.w).toBeLessThanOrEqual(winW + 0.01);
        expect(placed.y + placed.h).toBeLessThanOrEqual(winH + 0.01);
      }
    }
  });

  it('falls back to the center, and says so, when the target fills the window', () => {
    const fallback = placeCard(840, 540, { x: 0, y: 0, w: 840, h: 540 });
    expect(fallback.overlapsTarget).toBe(true);
    expect(fallback.side).toBe('center');

    const centered = centerCard(840, 540, [DEFAULT_CARD_WIDTH, DEFAULT_CARD_HEIGHT], 16);
    expect(centered).toMatchObject({ side: 'center', overlapsTarget: false, x: 250, y: 160 });
  });
});

describe('search', () => {
  it('ranks matches in terms highest and is deterministic', () => {
    const manifest = sampleManifest();
    const blank = searchManifest(manifest, 'BLANK OUTPUT', 'en');
    expect(blank.topicIds[0]).toBe('topic-empty-export');
    expect(blank.hits[0]?.id).toBe('topic-empty-export');
    expect(searchManifest(manifest, 'BLANK OUTPUT', 'en')).toEqual(blank);

    expect(searchManifest(manifest, 'lost sidebar', 'en').topicIds[0]).toBe('topic-lost-panel');

    const task = searchManifest(manifest, 'create shape', 'en', 'designer');
    expect(task.panelTaskHits[0]?.anchorId).toBe('btn-add');

    // The role boost does not hide answers for everyone.
    expect(searchManifest(manifest, 'panel', 'en', 'reviewer').topicIds).toContain('topic-lost-panel');
    expect(searchManifest(manifest, '   ', 'en').hits).toEqual([]);
  });
});

describe('persistence', () => {
  it('stores only learning state and resets only its own keys', () => {
    const store = new MemoryGuideStore();
    store.write('app.theme', 1, { dark: true });
    store.write(GUIDE_PREF_NAMESPACE, GUIDE_PREF_VERSION, { custom_app_flag: 'keep-me' });

    const ctrl = new GuideController(sampleManifest(), { store });
    ctrl.handleEvent('select-role', 'designer');
    ctrl.handleEvent('dismiss-beacon', 'beacon-layouts');
    ctrl.handleEvent('search-changed', 'secret-project-filename.dwg');
    ctrl.recordEvent('event.piece_added');
    ctrl.recordEvent('event.not_in_manifest');

    const stored = store.read(GUIDE_PREF_NAMESPACE, GUIDE_PREF_VERSION);
    for (const key of Object.keys(stored)) {
      expect([...GUIDE_PREF_KEYS, 'custom_app_flag']).toContain(key);
    }
    expect(JSON.stringify(stored)).not.toContain('secret-project-filename.dwg');
    expect(JSON.stringify(stored)).not.toContain('event.not_in_manifest');

    const reloaded = loadGuideProgress(store);
    expect(reloaded.firstRunSeen).toBe(true);
    expect(reloaded.activeRoleId).toBe('designer');
    expect(reloaded.dismissedBeacons.has('beacon-layouts')).toBe(true);
    expect(reloaded.completedChecklist.has('chk-add')).toBe(true);

    resetGuideProgress(store);
    expect(store.read(GUIDE_PREF_NAMESPACE, GUIDE_PREF_VERSION)).toEqual({
      custom_app_flag: 'keep-me',
    });
    expect(store.read('app.theme', 1)).toEqual({ dark: true });

    saveGuideProgress(store, reloaded);
    expect(loadGuideProgress(store)).toEqual(reloaded);
  });

  it('keeps progress in localStorage and survives a broken store', () => {
    const store = localStorageGuideStore(window.localStorage, 'test:');
    const first = new GuideController(sampleManifest(), { store });
    first.handleEvent('dismiss-first-run');
    expect(window.localStorage.getItem(`test:${GUIDE_PREF_NAMESPACE}@1`)).toContain('first_run_seen');
    expect(new GuideController(sampleManifest(), { store }).view().firstRunOpen).toBe(false);

    const broken = {
      read: () => {
        throw new Error('no storage');
      },
      write: () => {
        throw new Error('no storage');
      },
    };
    const ctrl = new GuideController(sampleManifest(), { store: broken });
    expect(ctrl.handleEvent('dismiss-first-run')).toBe(true);
    expect(ctrl.view().firstRunOpen).toBe(false);
  });
});

function mountedController(store?: MemoryGuideStore): GuideController {
  const ctrl = new GuideController(sampleManifest(), { store });
  ctrl.setWindowSize('main', MIN_SHELL_WIDTH, MIN_SHELL_HEIGHT);
  ctrl.reportAnchor(anchor('main', 'btn-add', 40, 60, 96, 32, 'Add piece'));
  ctrl.reportAnchor(anchor('main', 'btn-export', 680, 440, 110, 36, 'Export'));
  ctrl.reportAnchor(anchor('main', 'dock-layouts', 720, 12, 92, 28, 'Layouts'));
  return ctrl;
}

describe('controller', () => {
  it('runs tours: follow-along, check steps, unmounted steps and events', () => {
    const ctrl = mountedController(new MemoryGuideStore());
    const step = () => ctrl.activeTourStep()?.stepId;

    const roleLayout = vi.fn();
    ctrl.setRoleLayoutCallback(roleLayout);
    expect(ctrl.handleEvent('select-role', 'designer')).toBe(true);
    expect(roleLayout).toHaveBeenCalledWith('designer', 'layout-design');

    ctrl.handleEvent('set-active-panel', 'panel-inspector');
    expect(ctrl.view().helpTitle).toBe('Inspector');
    expect(ctrl.isChecklistCompleted('chk-visit-inspector')).toBe(true);

    // A milestone that waits for an event cannot be ticked by hand.
    expect(ctrl.handleEvent('complete-checklist', 'chk-add')).toBe(false);
    expect(ctrl.isChecklistCompleted('chk-add')).toBe(false);
    expect(ctrl.handleEvent('complete-checklist', 'chk-manual')).toBe(true);
    expect(ctrl.isChecklistCompleted('chk-manual')).toBe(true);
    expect(ctrl.view().checklist.find((c) => c.id === 'chk-manual')?.manual).toBe(true);
    expect(ctrl.view().checklist.find((c) => c.id === 'chk-add')?.manual).toBe(false);

    expect(ctrl.handleEvent('start-tour', 'tour-first-piece')).toBe(true);
    expect(step()).toBe('step-intro');
    ctrl.handleEvent('tour-next');
    expect(step()).toBe('step-add');
    // The action advances step-add and skips the unmounted optional step.
    ctrl.recordAction('piece.add');
    expect(step()).toBe('step-check');
    ctrl.handleEvent('tour-back');
    expect(step()).toBe('step-add');
    ctrl.handleEvent('tour-next');
    expect(step()).toBe('step-check');
    // A check step waits for its confirmation.
    ctrl.handleEvent('tour-next');
    expect(step()).toBe('step-check');
    expect(ctrl.view().spotlight.canNext).toBe(false);
    ctrl.handleEvent('tour-check-confirm');
    expect(step()).toBe('step-export');
    ctrl.recordEvent('event.exported');
    expect(step()).toBeUndefined();
    expect(ctrl.isTourCompleted('tour-first-piece')).toBe(true);

    // Jumping straight to the last step's event catches the tour up.
    ctrl.handleEvent('start-tour', 'tour-first-piece');
    expect(step()).toBe('step-intro');
    ctrl.recordEvent('event.exported');
    expect(step()).toBeUndefined();

    expect(ctrl.isChecklistCompleted('chk-add')).toBe(false);
    ctrl.recordEvent('event.piece_added');
    expect(ctrl.isChecklistCompleted('chk-add')).toBe(true);

    expect(ctrl.handleEvent('no-such-event' as never)).toBe(false);
  });

  it('does not count a tour as completed when a required step was stepped past', () => {
    const ctrl = mountedController();
    ctrl.handleEvent('start-tour', 'tour-first-piece');
    ctrl.handleEvent('tour-next'); // intro
    ctrl.handleEvent('tour-next'); // past the action step without doing it
    ctrl.handleEvent('tour-check-confirm');
    ctrl.recordAction('piece.export');
    expect(ctrl.activeTourStep()).toBeUndefined();
    expect(ctrl.isTourCompleted('tour-first-piece')).toBe(false);
  });

  it('blocks named actions in practice and discards on exit', () => {
    const ctrl = new GuideController(sampleManifest());
    let allowEnter = false;
    const entered: string[] = [];
    const exited: string[] = [];
    const hook: PracticeHook = {
      enterSandbox: (tourId) => {
        if (!allowEnter) throw new Error('sandbox busy');
        entered.push(tourId);
      },
      exitSandboxDiscard: (tourId) => void exited.push(tourId),
      isActionBlocked: (actionId) => actionId === 'piece.export',
    };
    ctrl.setPracticeHook(hook);
    ctrl.reportAnchor(anchor('main', 'btn-add', 40, 60, 96, 32, 'Add piece'));
    const ran: string[] = [];
    ctrl.setActionCallback((id) => void ran.push(id));

    expect(ctrl.handleEvent('start-practice', 'tour-first-piece')).toBe(false);
    expect(ctrl.isPracticeActive()).toBe(false);

    allowEnter = true;
    // Whatever starts a practice lesson, it runs in practice.
    expect(ctrl.handleEvent('start-tour', 'tour-first-piece')).toBe(true);
    expect(ctrl.isPracticeActive()).toBe(true);
    expect(ctrl.view().practiceBanner).not.toBe('');
    expect(entered).toEqual(['tour-first-piece']);

    expect(ctrl.isActionBlocked('piece.export')).toBe(true);
    expect(ctrl.invoke('piece.export')).toBe(false);
    expect(ctrl.view().practiceBanner).toContain('off during practice');
    expect(ctrl.isActionBlocked('piece.add')).toBe(false);
    expect(ctrl.invoke('piece.add')).toBe(true);
    expect(ran).toEqual(['piece.add']);

    expect(ctrl.handleEvent('exit-practice')).toBe(true);
    expect(ctrl.isPracticeActive()).toBe(false);
    expect(ctrl.view().practiceBanner).toBe('');
    expect(ctrl.activeTourStep()).toBeUndefined();
    expect(exited).toEqual(['tour-first-piece']);

    expect(ctrl.invoke('piece.export')).toBe(true);
  });

  it('records registered actions it runs, and restores panel layouts after practice', () => {
    const ctrl = mountedController();
    let layout = 'mine';
    const host: GuidePanelHost = {
      panelIds: () => ['panel-canvas', 'panel-inspector'],
      panelRect: () => ({ x: 0, y: 0, w: MIN_SHELL_WIDTH, h: MIN_SHELL_HEIGHT }),
      activatePanel: () => true,
      layoutIds: () => ['layout-design'],
      applyLayout: (id) => ((layout = id), true),
      captureLayout: () => layout,
      restoreLayout: (snapshot) => void (layout = snapshot as string),
    };
    ctrl.attachPanels('main', host);
    const add = vi.fn();
    ctrl.registerAction('piece.add', add);

    ctrl.handleEvent('select-role', 'designer');
    expect(layout).toBe('layout-design');
    ctrl.handleEvent('show-everything', 'true');
    expect(layout).toBe('mine');

    ctrl.handleEvent('start-tour', 'tour-first-piece');
    layout = 'changed during practice';
    expect(ctrl.invoke('piece.add')).toBe(true);
    expect(add).toHaveBeenCalledOnce();
    // Running the action through the controller advanced the lesson past it.
    expect(ctrl.activeTourStep()?.stepId).toBe('step-check');
    ctrl.handleEvent('tour-cancel');
    expect(layout).toBe('mine');
    expect([...ctrl.actionIds()]).toEqual(['piece.add']);
  });

  it('dismisses beacons for good and points "Show me" into other windows', () => {
    const store = new MemoryGuideStore();
    const ctrl = new GuideController(sampleManifest(), { store });
    ctrl.attachWindow('secondary');
    ctrl.setWindowSize('secondary', 900, 600);
    ctrl.reportAnchor(anchor('main', 'dock-layouts', 720, 12, 92, 28, 'Layouts'));
    ctrl.reportAnchor(anchor('secondary', 'btn-export', 50, 60, 100, 32, 'Export'));

    expect(ctrl.view().beacons.map((b) => b.id)).toEqual(['beacon-layouts']);

    expect(ctrl.handleEvent('show-me', 'btn-export')).toBe(true);
    const spot = ctrl.view().spotlight;
    expect(spot).toMatchObject({ active: true, windowId: 'secondary', targetVisible: true, title: 'Export' });
    expect(spot.body).toContain('"secondary"');
    expect(
      rectsIntersect(
        { x: spot.cardX, y: spot.cardY, w: spot.cardW, h: spot.cardH },
        { x: spot.targetX, y: spot.targetY, w: spot.targetW, h: spot.targetH },
      ),
    ).toBe(false);
    expect(ctrl.handleEvent('show-me', 'no-such-anchor')).toBe(false);
    ctrl.handleEvent('tour-next');
    expect(ctrl.view().spotlight.active).toBe(false);

    expect(ctrl.handleEvent('dismiss-beacon', 'beacon-layouts')).toBe(true);
    expect(ctrl.view().beacons).toEqual([]);
    const reloaded = new GuideController(sampleManifest(), { store });
    reloaded.reportAnchor(anchor('main', 'dock-layouts', 720, 12, 92, 28, 'Layouts'));
    expect(reloaded.view().beacons).toEqual([]);

    const fresh = new GuideController(sampleManifest());
    fresh.reportAnchor(anchor('main', 'dock-layouts', 720, 12, 92, 28, 'Layouts'));
    expect(fresh.view().beacons).toHaveLength(1);
    fresh.recordEvent('event.layout_changed');
    expect(fresh.view().beacons).toEqual([]);
  });

  it('opens surfaces in the window that asks, and only there', () => {
    const ctrl = new GuideController(sampleManifest());
    ctrl.attachWindow('second');
    ctrl.handleEvent('dismiss-first-run');
    ctrl.handleWindowEvent('second', 'toggle-help');
    expect(ctrl.windowView('second').helpOpen).toBe(true);
    expect(ctrl.windowView('main').helpOpen).toBe(false);
    expect(ctrl.hasSeenEvent('shell.help_opened')).toBe(false); // the manifest does not wait for it
    ctrl.handleWindowEvent('main', 'toggle-help');
    expect(ctrl.windowView('main').helpOpen).toBe(true);
    expect(ctrl.windowView('second').helpOpen).toBe(false);
    ctrl.detachWindow('second');
    expect(ctrl.windowIds()).toEqual(['main']);
  });

  it('clips targets to their panel, reveals hidden panels and skips controls that never mount', () => {
    vi.useFakeTimers();
    try {
      const ctrl = mountedController();
      let inspectorShown = false;
      const activated: string[] = [];
      const host: GuidePanelHost = {
        panelIds: () => ['panel-canvas', 'panel-inspector'],
        panelRect: (id) =>
          id === 'panel-canvas'
            ? { x: 0, y: 0, w: 400, h: 540 }
            : inspectorShown
              ? { x: 400, y: 0, w: 440, h: 540 }
              : null,
        activatePanel: (id) => {
          activated.push(id);
          inspectorShown = true;
          return true;
        },
      };
      ctrl.attachPanels('main', host);
      // The window's anchors answer a refresh, as mounted React anchors do.
      ctrl.attachWindow('main', {
        refreshAnchors: () => {
          ctrl.reportAnchor(anchor('main', 'btn-add', 40, 60, 96, 32, 'Add piece'));
          ctrl.reportAnchor(anchor('main', 'btn-export', 680, 440, 110, 36, 'Export'));
          return true;
        },
      });

      // The export button sits in the hidden inspector: not visible, but reachable.
      expect(ctrl.visibleAnchors().map((a) => a.anchorId)).toEqual(['btn-add']);
      ctrl.handleEvent('start-tour', 'tour-first-piece');
      ctrl.handleEvent('tour-next');
      ctrl.recordAction('piece.add');
      // The optional step's panel can be brought forward, so it is tried...
      expect(ctrl.activeTourStep()?.stepId).toBe('step-optional');
      expect(activated).toEqual(['panel-inspector']);
      // ...and skipped once its control has had its moment and is still not there.
      vi.advanceTimersByTime(200);
      expect(ctrl.activeTourStep()?.stepId).toBe('step-check');
      // Anchors that did not answer the refresh are gone.
      expect(ctrl.anchors().anchorIds().has('dock-layouts')).toBe(false);
      ctrl.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives a control that remounts a moment before skipping its step', () => {
    vi.useFakeTimers();
    try {
      const ctrl = mountedController();
      ctrl.handleEvent('start-tour', 'tour-first-piece');
      ctrl.unmountAnchor('main', 'btn-add');
      expect(ctrl.view().spotlight).toMatchObject({ stepId: 'step-intro', targetVisible: false });
      ctrl.reportAnchor(anchor('main', 'btn-add', 44, 60, 96, 32, 'Add piece'));
      vi.advanceTimersByTime(200);
      expect(ctrl.view().spotlight).toMatchObject({ stepId: 'step-intro', targetX: 44 });

      ctrl.unmountAnchor('main', 'btn-add');
      vi.advanceTimersByTime(200);
      expect(ctrl.activeTourStep()?.stepId).toBe('step-check');
      ctrl.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves all four empty states, with panel overrides', () => {
    const ctrl = new GuideController(sampleManifest());
    for (const kind of EMPTY_STATE_KINDS) {
      const view = ctrl.emptyState(kind);
      expect(view.kind).toBe(kind);
      expect(view.title).not.toBe('');
      expect(view.description).not.toBe('');
    }
    expect(ctrl.emptyState('no_data_yet', 'panel-canvas').title).toBe('Canvas is empty');
    expect(ctrl.emptyState('no_data_yet', 'panel-inspector').title).toBe('Nothing in this project yet');
  });

  it('reset reopens the first run and forgets the query', () => {
    const ctrl = createGuide(sampleManifestInput(), { store: new MemoryGuideStore() });
    expect(ctrl.view().firstRunOpen).toBe(true);
    ctrl.handleEvent('dismiss-first-run');
    expect(ctrl.view()).toMatchObject({ firstRunOpen: false, checklistOpen: true });
    ctrl.handleEvent('select-role', 'reviewer');
    ctrl.handleEvent('search-changed', 'query');
    expect(ctrl.view().searchQuery).toBe('query');
    ctrl.handleEvent('reset-guide');
    expect(ctrl.view()).toMatchObject({ firstRunOpen: true, searchQuery: '', activeRoleId: '' });
  });

  it('filters by role, searches the hub and follows the locale', () => {
    const ctrl = mountedController();
    ctrl.handleEvent('select-role', 'reviewer');
    expect(ctrl.view().tours).toEqual([]);
    expect(ctrl.view().checklist.map((c) => c.id)).toEqual(['chk-visit-inspector', 'chk-manual']);
    ctrl.handleEvent('show-everything', 'true');
    expect(ctrl.view().tours).toHaveLength(1);
    ctrl.handleEvent('search-changed', 'lost sidebar');
    expect(ctrl.view().topics.map((t) => t.id)).toEqual(['topic-lost-panel']);
    ctrl.handleEvent('search-changed', '');

    ctrl.handleEvent('open-help', 'panel-canvas');
    expect(ctrl.view()).toMatchObject({ helpOpen: true, helpTitle: 'Canvas' });
    ctrl.setLocale('fr-CA');
    expect(ctrl.view().helpTitle).toBe('Canevas');

    const notified = vi.fn();
    const unsubscribe = ctrl.subscribe(notified);
    ctrl.handleEvent('close-help');
    expect(notified).toHaveBeenCalledTimes(1);
    ctrl.handleEvent('close-help'); // nothing changed
    expect(notified).toHaveBeenCalledTimes(1);
    unsubscribe();
  });
});

describe('tours are tests', () => {
  it('checks references and the fresh-launch first step', () => {
    const manifest = sampleManifest();
    const env = sampleEnv();
    expect(checkCoverage(manifest, env).errors).toEqual([]);

    const broken = sampleEnv();
    broken.anchorIds.delete('btn-export');
    broken.actionIds.delete('piece.add');
    broken.panelIds.delete('panel-inspector');
    broken.layoutIds.delete('layout-review');
    broken.eventIds.delete('event.exported');
    const kinds = (errors: { kind: string }[]) => new Set(errors.map((e) => e.kind));
    expect(kinds(checkCoverage(manifest, broken).errors)).toEqual(
      new Set(['missing_anchor', 'missing_action', 'missing_panel', 'missing_layout', 'missing_event']),
    );

    const firstStep = (mutate: (env: ReturnType<typeof sampleEnv>) => void) => {
      const changed = sampleEnv();
      mutate(changed);
      return checkCoverage(manifest, changed).errors.find(
        (e) => e.kind === 'first_step_not_visible_on_fresh_launch',
      );
    };
    expect(firstStep((e) => e.freshLaunchAnchors.shift())).toMatchObject({
      reason: 'anchor is not mounted on fresh launch',
    });
    expect(firstStep((e) => (e.freshLaunchAnchors[0]!.visible = false))).toBeDefined();
    expect(firstStep((e) => (e.freshLaunchAnchors[0]!.named = false))).toMatchObject({
      reason: 'anchor has no visible name/label on fresh launch',
    });

    const noAnchor = sampleManifest();
    delete noAnchor.tours[0]!.steps[0]!.anchor_id;
    expect(
      checkCoverage(noAnchor, env).errors.some(
        (e) => e.kind === 'first_step_not_visible_on_fresh_launch' && e.anchorId === undefined,
      ),
    ).toBe(true);
  });

  it('reads the inventory from a live controller', () => {
    const ctrl = mountedController();
    ctrl.reportAnchor(anchor('main', 'opt-hidden-widget', 0, 0, 0, 0, 'Options'));
    for (const id of sampleEnv().actionIds) ctrl.registerAction(id, () => undefined);
    ctrl.addRoleLayout('layout-design', () => undefined);
    ctrl.addRoleLayout('layout-review', () => undefined);
    const env = coverageEnvFromLive(ctrl, {
      eventIds: sampleEnv().eventIds,
      panelIds: ['panel-canvas', 'panel-inspector'],
    });
    expect(env.freshLaunchAnchors.map((a) => a.anchorId)).not.toContain('opt-hidden-widget');
    expect(checkCoverage(ctrl.manifest, env).errors).toEqual([]);
  });

  function sim(overrides: Partial<TourSimEnv> & { missingEvents?: string[] } = {}): TourSimEnv {
    const rects: Record<string, [number, number, number, number, string]> = {
      'btn-add': [40, 60, 96, 32, 'Add piece'],
      'btn-export': [680, 440, 110, 36, 'Export'],
    };
    return {
      ensureAnchor: (id) => {
        const r = rects[id];
        return r ? anchor('main', id, ...r) : undefined;
      },
      performAction: (id) => {
        const event = { 'piece.add': 'event.piece_added', 'piece.export': 'event.exported' }[id];
        return event && !overrides.missingEvents?.includes(event) ? [event] : [];
      },
      ...overrides,
    };
  }

  it('runs a tour headlessly: steps, events, placement and unmounted skips', () => {
    const manifest = sampleManifest();
    const report = runTourHeadless(manifest, 'tour-first-piece', sim());
    expect(report.failures).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.steps.some((s) => s.stepId === 'step-optional' && s.skipped)).toBe(true);
    expect(report.steps.every((s) => !s.placement?.overlapsTarget)).toBe(true);
    expect(report.steps.find((s) => s.stepId === 'step-add')).toMatchObject({
      actionsRun: ['piece.add'],
      eventsSeen: ['event.piece_added'],
      windowSize: [MIN_SHELL_WIDTH, MIN_SHELL_HEIGHT],
    });

    const badEvent = runTourHeadless(manifest, 'tour-first-piece', sim({ missingEvents: ['event.exported'] }));
    expect(badEvent.ok).toBe(false);
    expect(badEvent.failures.some((f) => f.includes('event.exported'))).toBe(true);

    const badCheck = runTourHeadless(manifest, 'tour-first-piece', sim({ checkConfirm: () => false }));
    expect(badCheck.ok).toBe(false);
    expect(badCheck.failures.some((f) => f.includes('check confirmation'))).toBe(true);

    expect(() => runTourHeadless(manifest, 'nope', sim())).toThrow("unknown tour_id 'nope'");
  });
});

describe('journey fields', () => {
  const withJourney = () => {
    const input = sampleManifestInput();
    const tour = input.tours[0]!;
    tour.journey_id = 'journey-first-piece';
    tour.start_state = 'empty-project';
    tour.steps[1]!.input = [
      { kind: 'click', target: 'Add' },
      { kind: 'type', target: 'Name', value: '' },
      { kind: 'select', target: 'Fabric', value: 'Denim' },
      { kind: 'press', value: 'Ctrl K' },
    ];
    return input;
  };
  const messages = (input: unknown) =>
    loadErrors(() => parseManifest(input)).errors.map((e) => `${e.path}: ${e.message}`);

  it('accepts journey_id, start_state and input, and defaults input to []', () => {
    const manifest = parseManifest(JSON.stringify(withJourney()));
    const tour = manifest.tours[0]!;
    expect(tour.journey_id).toBe('journey-first-piece');
    expect(tour.start_state).toBe('empty-project');
    expect(tour.steps[1]!.input.map((i) => i.kind)).toEqual(['click', 'type', 'select', 'press']);
    expect(tour.steps[0]!.input).toEqual([]);
    expect(parseManifest(JSON.stringify(manifest))).toEqual(manifest);

    const nulls = withJourney() as unknown as { tours: Record<string, unknown>[] };
    nulls.tours[0]!.journey_id = null;
    nulls.tours[0]!.start_state = null;
    expect(parseManifest(nulls).tours[0]!.journey_id).toBeUndefined();
  });

  it('rejects malformed journey fields', () => {
    const empty = withJourney();
    empty.tours[0]!.journey_id = ' ';
    empty.tours[0]!.start_state = '';
    expect(messages(empty)).toEqual([
      'tours[0].journey_id: must not be empty',
      'tours[0].start_state: must not be empty',
    ]);

    const onInfo = withJourney();
    onInfo.tours[0]!.steps[0]!.input = [{ kind: 'click', target: 'Add' }];
    expect(messages(onInfo)).toEqual(['tours[0].steps[0].input: only an action step can carry input']);

    const bad = withJourney();
    bad.tours[0]!.steps[1]!.input = [
      { kind: 'click' },
      { kind: 'click', target: 'Add', value: 'x' },
      { kind: 'type', target: '', value: '' },
      { kind: 'select', target: 'Fabric', value: '' },
      { kind: 'press', target: 'Add', value: 'Ctrl K' },
      { kind: 'press' },
    ];
    expect(messages(bad)).toEqual([
      'tours[0].steps[1].input[0].target: click input must define target',
      'tours[0].steps[1].input[1].value: click input takes no value',
      'tours[0].steps[1].input[2].target: must not be empty',
      'tours[0].steps[1].input[3].value: must not be empty',
      'tours[0].steps[1].input[4].target: press input takes no target',
      'tours[0].steps[1].input[5].value: press input must define value',
    ]);

    const unknown = withJourney() as unknown as { tours: { steps: { input: object[] }[] }[] };
    unknown.tours[0]!.steps[1]!.input = [{ kind: 'drag', target: 'Add' }, { kind: 'click', target: 'Add', extra: 1 }];
    const paths = loadErrors(() => parseManifest(unknown)).errors.map((e) => e.path);
    expect(paths).toEqual(['tours[0].steps[1].input[0].kind', 'tours[0].steps[1].input[1].extra']);
  });

  it('checks what the application asks its guide to cover', () => {
    const manifest = parseManifest(withJourney());
    const env = sampleEnv();
    const errors = (requirements: Parameters<typeof checkCoverage>[2]) =>
      checkCoverage(manifest, env, requirements).errors.map(formatCoverageError);

    expect(
      errors({
        journeyIds: ['journey-first-piece'],
        fixtureStates: ['empty-project', 'dense'],
        surfaces: { 'panel-canvas': [] },
      }),
    ).toEqual([]);
    expect(errors({})).toEqual([]);

    expect(
      errors({
        journeyIds: ['journey-export'],
        fixtureStates: ['dense'],
        surfaces: { 'panel-inspector': [], 'panel-canvas': ['permission_limited'], nowhere: ['no_data_yet'] },
      }),
    ).toEqual([
      "journey 'journey-export': no tour has this journey_id",
      "tour 'tour-first-piece': unknown journey_id 'journey-first-piece'",
      "tour 'tour-first-piece': unknown start_state 'empty-project'",
      "surface 'panel-inspector': declares no empty state",
      "surface 'panel-canvas': panels[].empty_states has no 'permission_limited'",
      "surface 'nowhere': panels[].empty_states has no 'no_data_yet'",
    ]);
  });
});
