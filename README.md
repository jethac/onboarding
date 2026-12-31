# @jethac/onboarding

In-app onboarding for React, driven by one declarative manifest:

- **Spotlight tours** that follow what the person actually does, with a card that never covers the control it points at
- **Practice mode**, so a lesson can be done for real and then discarded
- **Contextual help** for the panel in use (`?` or `F1`)
- A **Guide Hub** with offline, plain-words search over tours, topics, tasks and shortcuts
- A **getting-started checklist** completed by real events, not by clicking "next"
- **Beacons**, **"Show me"** pointers, role focus, and **honest empty states**
- **Tours are tests**: a coverage check that fails your build when a tour points at a control that no longer exists

This is a React port of the Guide Kit in [jethac/forge](https://github.com/jethac/forge) (Rust + Slint). The manifest format is the same, so a manifest written for one works in the other.

## Install

```sh
npm install github:jethac/onboarding
```

React 18 or later. No other runtime dependencies.

## Quick start

```tsx
import {
  GuideAnchor, GuideHelpButton, GuideLayer, GuidePanel, GuideProvider,
  createGuide, localStorageGuideStore, useGuide, useGuideAction,
} from '@jethac/onboarding';
import '@jethac/onboarding/styles.css';
import manifest from './guide.json';

// Create the guide once. Without a store, progress lasts until the page reloads.
const guide = createGuide(manifest, { store: localStorageGuideStore() });

export function Root() {
  return (
    <GuideProvider controller={guide}>
      <App />
      <GuideLayer />
    </GuideProvider>
  );
}

function App() {
  const { recordEvent } = useGuide();
  // Run actions through the guide: tours and checklists then follow them,
  // and practice mode can hold them back.
  const add = useGuideAction('piece.add', () => {
    addPiece();
    recordEvent('event.piece_added'); // something really happened
  });

  return (
    <GuidePanel id="panel-canvas">
      <GuideAnchor id="btn-add">
        <button onClick={add}>Add piece</button>
      </GuideAnchor>
      <GuideHelpButton />
    </GuidePanel>
  );
}
```

`<GuideLayer />` renders every guide surface (first-run dialog, spotlight, checklist, help drawer, hub, beacons, practice banner) into `document.body`. A runnable example is in [`demo/`](demo): `npm run demo`.

## The manifest

A JSON document (or a typed object via `defineManifest`) with `schema_version: 1`. The JSON Schema ships as `@jethac/onboarding/schema.json`.

| Section | What it holds |
| --- | --- |
| `welcome`, `roles` | First-run dialog and role focus. A role can name a `layout_id` and a `welcome_tour_id`. |
| `panels` | Per-panel help: purpose, common tasks, shortcuts, tours, empty states. |
| `tours` | Steps of kind `info`, `action` (advances when `advance_on_action` / `advance_on_event` happens) or `check` (the person confirms). Optional `journey_id`, `start_state` and per-step `input` describe the tour as a journey test; the guide a person sees ignores them. |
| `checklist` | Items completed by `complete_on_event`, `complete_on_action` or `complete_on_panel`. Items with none of these get a "Mark done" button. |
| `topics` | Questions in the person's own words, with `terms` for search. |
| `beacons` | Dots on controls, hidden once dismissed or once `show_when_event_missing` has happened. |
| `empty_states` | Text for `no_data_yet`, `filtered_empty`, `not_configured` and `permission_limited`. |

Text is localized: `{ "en": "Add", "fr": "Ajouter" }`. Lookup falls back from the exact locale to its base language, then `en`, then the first key.

`createGuide` and `parseManifest` are strict: unknown fields, wrong types and dangling references throw a `ManifestLoadError` that lists every problem.

## Connecting your app

| You have | Use |
| --- | --- |
| A control a tour, topic or beacon points at | `<GuideAnchor id>` around it, or `useGuideAnchor(id)` for a ref |
| A region with its own help | `<GuidePanel id>`; for tabs pass `active` and `onActivate` so tours can bring it forward |
| A command | `useGuideAction(id, handler)`, which returns the function to call |
| Something that really happened | `useGuide().recordEvent(id)` |
| A layout per role | `useGuideRoleLayout(layoutId, apply)` |
| Your own modal dialog | `useGuideModal(open)`, so the spotlight waits behind it |
| Your own docking system | `panelHost` on the provider, instead of `<GuidePanel>` |
| A second window or popup | Another `<GuideProvider windowId="...">` on the same controller |

`<GuideAnchor>` adds no box to your layout (`display: contents`) and measures its children.

`useGuide()` also gives you `startTour`, `showMe`, `openHelp`, `toggleHelp`, `openHub`, `openChecklist` and `send(kind, arg)` for the full event protocol.

### Controls that are not always mounted

A tour step whose control is not on screen is skipped by default (`skip_if_unmounted: true`), after a short grace period (`anchorGraceMs`, 120 ms) in which it may appear.

If a control only appears *because of* the previous step (a button that exists once an item is open), set `skip_if_unmounted: false` on its step so the tour waits for it. If a control lives in an inactive tab, either keep the tab's content mounted or give `<GuidePanel>` an `onActivate` that selects the tab.

### Practice mode

A tour with `practice_allowed: true` runs in practice. Tell the guide how to protect real data:

```tsx
<GuideProvider
  controller={guide}
  practiceHook={{
    enterSandbox: () => snapshot(),          // remember the real state
    exitSandboxDiscard: () => restore(),     // put it back
    isActionBlocked: (id) => id === 'project.delete',
  }}
>
```

Blocked actions do nothing during practice and the banner says why.

## Tours are tests

Render your app in a test and check the manifest against what is really there:

```tsx
import { checkCoverage, coverageEnvFromLive, formatCoverageError } from '@jethac/onboarding';

render(<Root />);
const env = coverageEnvFromLive(guide, {
  eventIds: ['event.piece_added', 'event.exported'],
  anchorIds: ['btn-in-a-dialog'], // controls that exist but are not mounted at launch
});
expect(checkCoverage(guide.manifest, env).errors.map(formatCoverageError)).toEqual([]);
```

Renaming or removing an anchor, action, panel, layout or event that the manifest names fails the check. `runTourHeadless` walks a tour without a DOM. Pass a third argument to also check what your app asks of its guide: `checkCoverage(manifest, env, { journeyIds, fixtureStates, surfaces })` fails when a journey has no tour with that `journey_id`, when a tour names an unknown `journey_id` or `start_state`, or when a listed surface declares no empty state of its own. The step `input` entries (`click`, `type`, `select`, `press`) are read and validated, but nothing in this package performs them yet.

jsdom does no layout, so mock `getBoundingClientRect` to give elements a size (see [`tests/demo.test.tsx`](tests/demo.test.tsx)).

## Theming and text

Styles are plain CSS under an `ob-` prefix, themed with custom properties:

```css
.ob-root { --ob-color-accent: #7c3aed; --ob-radius-lg: 14px; --ob-z-index: 5000; }
```

`theme` on the provider is `'light'`, `'dark'` or `'auto'` (follows the system). Set `--ob-header-height` if a fixed header should stay clear of the checklist and help drawer.

UI strings are English by default; pass `strings` to the provider to replace any of them, and `messages` to `createGuide` for the controller's status text. Manifest text follows `locale`.

## Without React

`@jethac/onboarding/core` is the manifest, state machine, placement solver, search and coverage runner with no React or DOM dependency. Attach a window with `controller.attachWindow(id, sink)`, report anchors with `reportAnchor`, and render `controller.windowView(id)`.

## Differences from Forge's Guide Kit

- Progress is stored under the namespace `onboarding.guide`, not `forge.guide`.
- A step whose panel can be brought forward counts as mountable even before its anchor is registered, because React tabs often unmount their content.
- Without a panel host that owns a step's panel, the target is not clipped to the panel.
- "Mark done" appears on checklist items that have no `complete_on_*` trigger.
- "Show me" leaves practice mode only once it has confirmed the target exists.
- Anchors are measured in viewport coordinates and overlays are `position: fixed`.

## Development

```sh
npm test          # vitest: core, components, demo coverage
npm run typecheck
npm run build     # dist/index.js, dist/core.js, dist/styles.css, types
npm run demo
```

## License

MIT. Ported from the MIT-licensed Guide Kit in jethac/forge.
