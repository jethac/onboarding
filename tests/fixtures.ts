import {
  defineManifest,
  type AnchorRect,
  type CoverageEnv,
  type GuideManifest,
  type GuideManifestInput,
} from '../src/core';

export function anchor(
  windowId: string,
  anchorId: string,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
): AnchorRect {
  return { anchorId, windowId, x, y, width, height, visible: true, named: label !== '', label };
}

const en = (text: string) => ({ en: text });

/** The manifest Forge's Guide Kit tests use, in JSON form. */
export function sampleManifestInput(): GuideManifestInput {
  return {
    schema_version: 1,
    app_id: 'forge-demo',
    app_name: { en: 'Forge Demo', fr: 'Forge Démo' },
    default_locale: 'en',
    welcome: {
      title: en('Welcome to Forge'),
      body: en('Pick a focus to tailor your layout and tasks.'),
      default_role_id: 'designer',
    },
    roles: [
      {
        id: 'designer',
        label: en('Designer'),
        description: en('Draft and preview pieces.'),
        layout_id: 'layout-design',
        primary_panels: ['panel-canvas', 'panel-inspector'],
        welcome_tour_id: 'tour-first-piece',
      },
      {
        id: 'reviewer',
        label: en('Reviewer'),
        description: en('Inspect exports and check errors.'),
        layout_id: 'layout-review',
        primary_panels: ['panel-inspector'],
      },
    ],
    global_shortcuts: [{ keys: '?', description: en('Toggle contextual help') }],
    panels: [
      {
        id: 'panel-canvas',
        title: { en: 'Canvas', fr: 'Canevas' },
        purpose: en('Arrange and inspect your work.'),
        common_tasks: [
          {
            label: en('Add a new piece'),
            action_id: 'piece.add',
            tour_id: 'tour-first-piece',
            anchor_id: 'btn-add',
            terms: ['create shape', 'new part'],
          },
        ],
        shortcuts: [{ keys: 'Ctrl+N', description: en('Add piece') }],
        tour_ids: ['tour-first-piece'],
        empty_states: {
          no_data_yet: {
            title: en('Canvas is empty'),
            description: en('Drop a template or click Add.'),
            primary_label: en('Add piece'),
            primary_action_id: 'piece.add',
          },
        },
      },
      {
        id: 'panel-inspector',
        title: en('Inspector'),
        purpose: en('Adjust dimensions and export settings.'),
      },
    ],
    checklist: [
      {
        id: 'chk-add',
        role_ids: ['designer'],
        kind: 'try',
        title: en('Add your first piece'),
        summary: en('Use the Add button to place a starter piece.'),
        action_id: 'piece.add',
        tour_id: 'tour-first-piece',
        panel_id: 'panel-canvas',
        complete_on_event: 'event.piece_added',
      },
      {
        id: 'chk-visit-inspector',
        role_ids: ['designer', 'reviewer'],
        kind: 'learn',
        title: en('Open the Inspector'),
        summary: en('View properties for the selected piece.'),
        panel_id: 'panel-inspector',
        complete_on_panel: 'panel-inspector',
      },
      {
        id: 'chk-manual',
        kind: 'check',
        title: en('Read safety notes'),
        summary: en('Confirm you reviewed export checks.'),
      },
    ],
    tours: [
      {
        id: 'tour-first-piece',
        role_ids: ['designer'],
        title: en('First piece walkthrough'),
        description: en('Add, check, and export a starter piece.'),
        practice_allowed: true,
        steps: [
          {
            id: 'step-intro',
            kind: 'info',
            anchor_id: 'btn-add',
            panel_id: 'panel-canvas',
            title: en('Start here'),
            body: en('This button creates your first piece.'),
            terms: ['begin', 'start'],
          },
          {
            id: 'step-add',
            kind: 'action',
            anchor_id: 'btn-add',
            panel_id: 'panel-canvas',
            title: en('Add a piece'),
            body: en('Click Add to insert a starter shape.'),
            terms: ['insert', 'new piece'],
            action_prompt: en('Click Add'),
            advance_on_action: 'piece.add',
            advance_on_event: 'event.piece_added',
            expected_event: 'event.piece_added',
          },
          {
            id: 'step-optional',
            kind: 'info',
            anchor_id: 'opt-hidden-widget',
            panel_id: 'panel-inspector',
            title: en('Optional widget'),
            body: en('Only shown when advanced tools are open.'),
          },
          {
            id: 'step-check',
            kind: 'check',
            anchor_id: 'btn-export',
            panel_id: 'panel-inspector',
            title: en('Check before exporting'),
            body: en('Verify dimensions are non-zero.'),
            terms: ['verify', 'zero size'],
            check_prompt: en('Confirm there are no open contour warnings before exporting.'),
          },
          {
            id: 'step-export',
            kind: 'action',
            anchor_id: 'btn-export',
            panel_id: 'panel-inspector',
            title: en('Export the piece'),
            body: en('Run export to produce the output file.'),
            terms: ['save output', 'download'],
            action_prompt: en('Click Export'),
            advance_on_action: 'piece.export',
            advance_on_event: 'event.exported',
            expected_event: 'event.exported',
          },
        ],
      },
    ],
    topics: [
      {
        id: 'topic-empty-export',
        question: en('Why is the export empty?'),
        answer: en('Add at least one closed piece before exporting.'),
        terms: ['blank output', 'missing file', 'export is empty'],
        tour_id: 'tour-first-piece',
        anchor_id: 'btn-export',
        action_id: 'piece.export',
        panel_ids: ['panel-inspector'],
        role_ids: ['reviewer'],
      },
      {
        id: 'topic-lost-panel',
        question: en('Where did this panel go?'),
        answer: en('Reset the layout from the Layouts menu.'),
        terms: ['lost sidebar', 'panel disappeared', 'restore layout'],
        anchor_id: 'dock-layouts',
        panel_ids: ['panel-canvas'],
      },
    ],
    beacons: [
      {
        id: 'beacon-layouts',
        anchor_id: 'dock-layouts',
        panel_id: 'panel-canvas',
        title: en('Arrange panels'),
        body: en('Drag tabs or switch saved layouts here.'),
        action_label: en('Try tour'),
        tour_id: 'tour-first-piece',
        show_when_event_missing: 'event.layout_changed',
        show_on_first_run: true,
      },
    ],
    empty_states: {
      not_configured: {
        title: en('Connect an output folder'),
        description: en('Choose where exported files are saved.'),
        primary_label: en('Choose folder'),
        primary_action_id: 'settings.choose_output',
        guide_topic_id: 'topic-empty-export',
      },
      no_data_yet: {
        title: en('Nothing in this project yet'),
        description: en('Add your first piece to get started.'),
        primary_label: en('Add piece'),
        primary_action_id: 'piece.add',
      },
      filtered_empty: {
        title: en('No matching items'),
        description: en('Try clearing the active filter.'),
        primary_label: en('Clear filter'),
        primary_action_id: 'filter.clear',
      },
      permission_limited: {
        title: en('Read-only workspace'),
        description: en('You do not have permission to edit here.'),
        primary_label: en('Request access'),
        primary_action_id: 'workspace.request_access',
        guide_topic_id: 'topic-lost-panel',
      },
    },
  };
}

export function sampleManifest(): GuideManifest {
  return defineManifest(sampleManifestInput());
}

export function sampleEnv(): CoverageEnv {
  return {
    anchorIds: new Set(['btn-add', 'btn-export', 'dock-layouts', 'opt-hidden-widget']),
    actionIds: new Set([
      'piece.add',
      'piece.export',
      'settings.choose_output',
      'filter.clear',
      'workspace.request_access',
    ]),
    eventIds: new Set(['event.piece_added', 'event.exported', 'event.layout_changed']),
    panelIds: new Set(['panel-canvas', 'panel-inspector']),
    layoutIds: new Set(['layout-design', 'layout-review']),
    freshLaunchAnchors: [
      anchor('main', 'btn-add', 40, 60, 96, 32, 'Add piece'),
      anchor('main', 'btn-export', 150, 60, 96, 32, 'Export'),
      anchor('main', 'dock-layouts', 720, 12, 92, 28, 'Layouts'),
    ],
  };
}
