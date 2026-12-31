// "Tours are tests": coverage checking and headless tour execution.

import { isRenderable, isVisibleNamed, type AnchorRect } from './anchors';
import { GuideController, SHELL_EVENTS } from './controller';
import {
  EMPTY_STATE_KINDS,
  eventReferences,
  findTour,
  validateManifest,
  type EmptyStateKind,
  type EmptyStateSpec,
  type GuideManifest,
  type ManifestError,
} from './manifest';
import {
  MIN_SHELL_HEIGHT,
  MIN_SHELL_WIDTH,
  rectsIntersect,
  type CardPlacement,
} from './placement';

/** What the application really has, for {@link checkCoverage} to compare the manifest with. */
export interface CoverageEnv {
  anchorIds: Set<string>;
  actionIds: Set<string>;
  panelIds: Set<string>;
  layoutIds: Set<string>;
  /** Events the application records, beside {@link SHELL_EVENTS}. */
  eventIds: Set<string>;
  /** Anchors present on a clean first launch, for the first-step rule. */
  freshLaunchAnchors: AnchorRect[];
}

export interface CoverageEnvOptions {
  /**
   * Anchors of controls that exist but are not mounted on a fresh launch (a
   * dialog's button, an inactive tab's field). Steps that target them should
   * keep `skip_if_unmounted` or be reached through an earlier step.
   */
  anchorIds?: Iterable<string>;
  /** Events the application records. */
  eventIds?: Iterable<string>;
  /** Actions beside the ones registered with the controller. */
  actionIds?: Iterable<string>;
  /** Layouts beside the ones the controller knows. */
  layoutIds?: Iterable<string>;
  /** Panels beside the ones of attached panel hosts. */
  panelIds?: Iterable<string>;
}

/**
 * Reads the inventory from a running application: the anchors its windows
 * reported, the panels and layouts it attached and the actions it registered.
 * Call it on a fresh launch, before any interaction, so that renaming or
 * removing a real control fails the check.
 */
export function coverageEnvFromLive(
  controller: GuideController,
  options: CoverageEnvOptions = {},
): CoverageEnv {
  return {
    anchorIds: new Set([...controller.anchors().anchorIds(), ...(options.anchorIds ?? [])]),
    actionIds: new Set([...controller.actionIds(), ...(options.actionIds ?? [])]),
    panelIds: new Set([...controller.panelIds(), ...(options.panelIds ?? [])]),
    layoutIds: new Set([...controller.layoutIds(), ...(options.layoutIds ?? [])]),
    eventIds: new Set(options.eventIds ?? []),
    freshLaunchAnchors: controller.visibleAnchors(),
  };
}

/**
 * What the application itself asks its guide to cover, as the optional third
 * argument of {@link checkCoverage}. Anything left out is not checked.
 */
export interface CoverageRequirements {
  /**
   * Journeys that each need a tour with that `journey_id`. A tour naming a
   * journey outside the list is an error too.
   */
  journeyIds?: Iterable<string>;
  /**
   * Surfaces (panels) that need empty states of their own in
   * `panels[].empty_states`: the kinds each can show, or `[]` for any.
   */
  surfaces?: Record<string, readonly EmptyStateKind[]>;
  /** The fixture states there are; every tour's `start_state` must be one. */
  fixtureStates?: Iterable<string>;
}

/** A failure reported by {@link checkCoverage}. */
export type CoverageError =
  | { kind: 'manifest_invalid'; errors: ManifestError[] }
  | { kind: 'missing_anchor'; context: string; anchorId: string }
  | { kind: 'missing_action'; context: string; actionId: string }
  | { kind: 'missing_panel'; context: string; panelId: string }
  | { kind: 'missing_layout'; roleId: string; layoutId: string }
  /** Nothing records the event, so whatever waits for it never finishes. */
  | { kind: 'missing_event'; context: string; eventId: string }
  | { kind: 'missing_ref'; context: string; refKind: string; targetId: string }
  /** No tour has this `journey_id`. */
  | { kind: 'missing_tour_for_journey'; journeyId: string }
  /**
   * The surface does not say what it shows when it is empty. `emptyKind` is
   * absent when it declares no empty state at all and no kind was asked for.
   */
  | { kind: 'missing_empty_state'; surfaceId: string; emptyKind?: EmptyStateKind }
  /** Every tour's first step must point at a visible, named control on a fresh launch. */
  | {
      kind: 'first_step_not_visible_on_fresh_launch';
      tourId: string;
      stepId: string;
      anchorId?: string;
      reason: string;
    };

export function formatCoverageError(error: CoverageError): string {
  switch (error.kind) {
    case 'manifest_invalid':
      return [
        `manifest invalid (${error.errors.length} error(s))`,
        ...error.errors.map((e) => `  - ${e.path}: ${e.message}`),
      ].join('\n');
    case 'missing_anchor':
      return `${error.context}: unknown anchor_id '${error.anchorId}'`;
    case 'missing_action':
      return `${error.context}: unknown action_id '${error.actionId}'`;
    case 'missing_panel':
      return `${error.context}: unknown panel_id '${error.panelId}'`;
    case 'missing_layout':
      return `role '${error.roleId}': unknown layout_id '${error.layoutId}'`;
    case 'missing_event':
      return `${error.context}: nothing records event '${error.eventId}'`;
    case 'missing_ref':
      return `${error.context}: unknown ${error.refKind} '${error.targetId}'`;
    case 'missing_tour_for_journey':
      return `journey '${error.journeyId}': no tour has this journey_id`;
    case 'missing_empty_state':
      return error.emptyKind === undefined
        ? `surface '${error.surfaceId}': declares no empty state`
        : `surface '${error.surfaceId}': panels[].empty_states has no '${error.emptyKind}'`;
    case 'first_step_not_visible_on_fresh_launch': {
      const anchor = error.anchorId === undefined ? '' : ` (anchor '${error.anchorId}')`;
      return `tour '${error.tourId}' first step '${error.stepId}'${anchor} is not a visible, named control on fresh launch: ${error.reason}`;
    }
  }
}

export interface CoverageReport {
  ok: boolean;
  errors: CoverageError[];
  checkedTours: number;
  checkedAnchors: number;
  checkedActions: number;
  checkedPanels: number;
  checkedLayouts: number;
}

/**
 * Checks every anchor, action, panel, layout, event and internal reference
 * the manifest names against `env`, and the first-step rule: every tour's
 * first step must target a visible, named control on a fresh launch. With
 * `requirements`, also checks that every journey has a tour, that the named
 * surfaces declare their empty states, and that every `journey_id` and
 * `start_state` a tour names is a known one.
 */
export function checkCoverage(
  manifest: GuideManifest,
  env: CoverageEnv,
  requirements: CoverageRequirements = {},
): CoverageReport {
  const report: CoverageReport = {
    ok: true,
    errors: [],
    checkedTours: 0,
    checkedAnchors: 0,
    checkedActions: 0,
    checkedPanels: 0,
    checkedLayouts: 0,
  };
  const errors = report.errors;

  const invalid = validateManifest(manifest);
  if (invalid.length > 0) errors.push({ kind: 'manifest_invalid', errors: invalid });

  for (const { context, eventId } of eventReferences(manifest)) {
    if (!env.eventIds.has(eventId) && !SHELL_EVENTS.includes(eventId)) {
      errors.push({ kind: 'missing_event', context, eventId });
    }
  }

  const tourIds = new Set(manifest.tours.map((t) => t.id));
  const topicIds = new Set(manifest.topics.map((t) => t.id));

  const anchor = (context: string, anchorId: string | undefined) => {
    if (anchorId === undefined) return;
    report.checkedAnchors += 1;
    if (!env.anchorIds.has(anchorId)) errors.push({ kind: 'missing_anchor', context, anchorId });
  };
  const action = (context: string, actionId: string | undefined) => {
    if (actionId === undefined) return;
    report.checkedActions += 1;
    if (!env.actionIds.has(actionId)) errors.push({ kind: 'missing_action', context, actionId });
  };
  const panel = (context: string, panelId: string | undefined) => {
    if (panelId === undefined) return;
    report.checkedPanels += 1;
    if (!env.panelIds.has(panelId)) errors.push({ kind: 'missing_panel', context, panelId });
  };
  const tourRef = (context: string, tourId: string | undefined) => {
    if (tourId !== undefined && !tourIds.has(tourId)) {
      errors.push({ kind: 'missing_ref', context, refKind: 'tour_id', targetId: tourId });
    }
  };
  const emptyState = (context: string, spec: EmptyStateSpec) => {
    action(context, spec.primary_action_id);
    action(context, spec.secondary_action_id);
    if (spec.guide_topic_id !== undefined && !topicIds.has(spec.guide_topic_id)) {
      errors.push({
        kind: 'missing_ref',
        context,
        refKind: 'guide_topic_id',
        targetId: spec.guide_topic_id,
      });
    }
  };

  for (const role of manifest.roles) {
    report.checkedLayouts += 1;
    if (!env.layoutIds.has(role.layout_id)) {
      errors.push({ kind: 'missing_layout', roleId: role.id, layoutId: role.layout_id });
    }
    for (const panelId of role.primary_panels) panel(`role '${role.id}'`, panelId);
  }

  for (const spec of manifest.panels) {
    panel(`panel '${spec.id}'`, spec.id);
    spec.common_tasks.forEach((task, i) => {
      const context = `panel '${spec.id}'.common_tasks[${i}]`;
      action(context, task.action_id);
      anchor(context, task.anchor_id);
      tourRef(context, task.tour_id);
    });
    for (const kind of EMPTY_STATE_KINDS) {
      const override = spec.empty_states?.[kind];
      if (override) emptyState(`panel '${spec.id}'.empty_states.${kind}`, override);
    }
  }

  for (const item of manifest.checklist) {
    const context = `checklist '${item.id}'`;
    action(context, item.action_id);
    action(context, item.complete_on_action);
    panel(context, item.panel_id);
    panel(context, item.complete_on_panel);
    tourRef(context, item.tour_id);
  }

  for (const topic of manifest.topics) {
    const context = `topic '${topic.id}'`;
    anchor(context, topic.anchor_id);
    action(context, topic.action_id);
    for (const panelId of topic.panel_ids) panel(context, panelId);
    tourRef(context, topic.tour_id);
  }

  for (const beacon of manifest.beacons) {
    const context = `beacon '${beacon.id}'`;
    anchor(context, beacon.anchor_id);
    panel(context, beacon.panel_id);
    action(context, beacon.action_id);
    tourRef(context, beacon.tour_id);
  }

  for (const kind of EMPTY_STATE_KINDS) {
    emptyState(`empty_states.${kind}`, manifest.empty_states[kind]);
  }

  for (const tour of manifest.tours) {
    report.checkedTours += 1;
    for (const step of tour.steps) {
      const context = `tour '${tour.id}'.step '${step.id}'`;
      anchor(context, step.anchor_id);
      panel(context, step.panel_id);
      action(context, step.advance_on_action);
    }

    const first = tour.steps[0];
    if (!first) continue;
    const fail = (reason: string) =>
      errors.push({
        kind: 'first_step_not_visible_on_fresh_launch',
        tourId: tour.id,
        stepId: first.id,
        anchorId: first.anchor_id,
        reason,
      });
    if (first.anchor_id === undefined) {
      fail('first step has no anchor_id');
      continue;
    }
    const matching = env.freshLaunchAnchors.filter((a) => a.anchorId === first.anchor_id);
    if (matching.length === 0) fail('anchor is not mounted on fresh launch');
    else if (!matching.some(isVisibleNamed)) {
      fail(
        matching.some(isRenderable)
          ? 'anchor has no visible name/label on fresh launch'
          : 'anchor is hidden or zero-sized on fresh launch',
      );
    }
  }

  const journeyIds = new Set(requirements.journeyIds ?? []);
  const fixtureStates = new Set(requirements.fixtureStates ?? []);
  const covered = new Set(manifest.tours.map((t) => t.journey_id));
  for (const journeyId of journeyIds) {
    if (!covered.has(journeyId)) errors.push({ kind: 'missing_tour_for_journey', journeyId });
  }
  for (const tour of manifest.tours) {
    for (const [refKind, id, known] of [
      ['journey_id', tour.journey_id, journeyIds],
      ['start_state', tour.start_state, fixtureStates],
    ] as const) {
      if (id !== undefined && known.size > 0 && !known.has(id)) {
        errors.push({ kind: 'missing_ref', context: `tour '${tour.id}'`, refKind, targetId: id });
      }
    }
  }
  for (const [surfaceId, kinds] of Object.entries(requirements.surfaces ?? {})) {
    const declared = manifest.panels.find((p) => p.id === surfaceId)?.empty_states ?? {};
    if (kinds.length === 0 && Object.keys(declared).length === 0) {
      errors.push({ kind: 'missing_empty_state', surfaceId });
    }
    for (const emptyKind of kinds) {
      if (!declared[emptyKind]) errors.push({ kind: 'missing_empty_state', surfaceId, emptyKind });
    }
  }

  report.ok = errors.length === 0;
  return report;
}

/** The application, as simulated for {@link runTourHeadless}. */
export interface TourSimEnv {
  /** Returns the anchor's geometry if its control is there, else `undefined`. */
  ensureAnchor(anchorId: string): AnchorRect | undefined;
  /** Runs the action and returns the events the application emits for it. */
  performAction(actionId: string): string[];
  /** Window size for placement checks. Defaults to the smallest supported, 840×540. */
  windowSize?(): readonly [number, number];
  /** Answers a check step. Defaults to confirming. */
  checkConfirm?(stepId: string): boolean;
  /** Whether the event a step waits for happens. Defaults to yes. */
  triggerEvent?(eventId: string): boolean;
}

export interface StepTrace {
  stepId: string;
  skipped: boolean;
  windowSize: readonly [number, number];
  placement?: CardPlacement;
  actionsRun: string[];
  eventsSeen: string[];
}

export interface TourRunReport {
  tourId: string;
  ok: boolean;
  completed: boolean;
  steps: StepTrace[];
  failures: string[];
}

/**
 * Runs a tour without a window against `sim`, through the real controller:
 * checks that the card never covers its target at `sim.windowSize()`, that
 * expected events arrive and that steps without a control are skipped.
 * Throws if `tourId` is not in the manifest.
 */
export function runTourHeadless(
  manifest: GuideManifest,
  tourId: string,
  sim: TourSimEnv,
): TourRunReport {
  const tour = findTour(manifest, tourId);
  if (!tour) throw new Error(`unknown tour_id '${tourId}'`);

  const controller = new GuideController(manifest);
  const winSize = sim.windowSize?.() ?? ([MIN_SHELL_WIDTH, MIN_SHELL_HEIGHT] as const);
  controller.setWindowSize('main', winSize[0], winSize[1]);

  const report: TourRunReport = { tourId, ok: false, completed: false, steps: [], failures: [] };
  const finish = () => {
    report.completed = controller.isTourCompleted(tourId);
    if (!report.completed && report.failures.length === 0) {
      report.failures.push(`tour '${tourId}' did not reach completion`);
    }
    report.ok = report.completed && report.failures.length === 0;
    controller.dispose();
    return report;
  };

  // Mount what is there, so step resolution and skipping match reality.
  const unmounted = new Set<string>();
  for (const step of tour.steps) {
    if (step.anchor_id === undefined) continue;
    const rect = sim.ensureAnchor(step.anchor_id);
    if (rect) {
      controller.setWindowSize(rect.windowId, winSize[0], winSize[1]);
      controller.reportAnchor(rect);
    } else {
      unmounted.add(step.id);
      if (!step.skip_if_unmounted) {
        report.failures.push(
          `step '${step.id}': required anchor '${step.anchor_id}' is unmounted and skip_if_unmounted is false`,
        );
      }
    }
  }
  for (const step of tour.steps) {
    if (unmounted.has(step.id) && step.skip_if_unmounted) {
      report.steps.push({
        stepId: step.id,
        skipped: true,
        windowSize: winSize,
        actionsRun: [],
        eventsSeen: [],
      });
    }
  }

  if (!controller.handleEvent('start-tour', tourId)) {
    report.failures.push(`failed to start tour '${tourId}'`);
    return finish();
  }

  const emitted = new Set<string>();
  const maxIterations = tour.steps.length * 2 + 2;
  for (let i = 0; i < maxIterations; i += 1) {
    const active = controller.activeTourStep();
    if (!active) break;
    const step = tour.steps[active.stepIndex]!;
    const spot = controller.view().spotlight;

    let placement: CardPlacement | undefined;
    if (spot.targetVisible) {
      const card = { x: spot.cardX, y: spot.cardY, w: spot.cardW, h: spot.cardH };
      const target = { x: spot.targetX, y: spot.targetY, w: spot.targetW, h: spot.targetH };
      const overlapsTarget = rectsIntersect(card, target);
      placement = { ...card, side: spot.cardSide, overlapsTarget };
      if (overlapsTarget) {
        report.failures.push(
          `step '${step.id}': spotlight card covers target at ${winSize[0]}x${winSize[1]}`,
        );
      }
    }

    const trace: StepTrace = {
      stepId: active.stepId,
      skipped: false,
      windowSize: winSize,
      placement,
      actionsRun: [],
      eventsSeen: [],
    };
    const emit = (eventId: string) => {
      emitted.add(eventId);
      trace.eventsSeen.push(eventId);
      controller.recordEvent(eventId);
    };

    if (step.kind === 'info') {
      if (step.expected_event !== undefined && !emitted.has(step.expected_event)) {
        report.failures.push(
          `step '${step.id}': expected event '${step.expected_event}' was not emitted`,
        );
      }
      controller.handleEvent('tour-next');
    } else if (step.kind === 'action') {
      if (step.advance_on_action !== undefined) {
        const actionId = step.advance_on_action;
        trace.actionsRun.push(actionId);
        const events = sim.performAction(actionId);
        controller.recordAction(actionId);
        events.forEach(emit);
        if (step.expected_event !== undefined && !emitted.has(step.expected_event)) {
          report.failures.push(
            `step '${step.id}': action '${actionId}' did not emit expected event '${step.expected_event}'`,
          );
        }
      } else if (step.advance_on_event !== undefined) {
        if (sim.triggerEvent?.(step.advance_on_event) ?? true) {
          emit(step.advance_on_event);
        } else {
          report.failures.push(
            `step '${step.id}': event '${step.advance_on_event}' was not emitted`,
          );
          controller.handleEvent('tour-skip');
        }
      }
      // A step that did not move (broken wiring) must not spin.
      if (controller.activeTourStep()?.stepId === active.stepId) {
        report.failures.push(`step '${step.id}': did not advance after action/event`);
        report.steps.push(trace);
        break;
      }
    } else if (sim.checkConfirm?.(step.id) ?? true) {
      controller.handleEvent('tour-check-confirm');
    } else {
      report.failures.push(`step '${step.id}': check confirmation returned false`);
      controller.handleEvent('tour-skip');
    }

    report.steps.push(trace);
  }

  return finish();
}
