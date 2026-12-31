// Declarative guide manifest: types, localization fallback, strict loading and validation.
//
// The format is the Forge Guide Kit manifest (schema_version 1), field for field,
// so one manifest can drive a Forge desktop shell and a React app.

/** The manifest schema version this library reads. */
export const GUIDE_SCHEMA_VERSION = 1;

/** Locale tags (`"en"`, `"en-GB"`, `"fr"`) mapped to text. */
export type LocalizedText = Record<string, string>;

/**
 * Resolves text for `locale`: the exact tag, then its base language
 * (`"fr-CA"` to `"fr"`), then `"en"`, then the first entry, then `""`.
 */
export function resolveText(text: LocalizedText | undefined, locale: string): string {
  if (!text) return '';
  if (Object.hasOwn(text, locale)) return text[locale]!;
  const cut = locale.search(/[-_]/);
  if (cut >= 0) {
    const base = locale.slice(0, cut);
    if (Object.hasOwn(text, base)) return text[base]!;
  }
  if (Object.hasOwn(text, 'en')) return text.en!;
  const first = Object.keys(text).sort()[0];
  return first === undefined ? '' : text[first]!;
}

export interface ShortcutSpec {
  keys: string;
  description: LocalizedText;
}

export interface WelcomeSpec {
  title: LocalizedText;
  body: LocalizedText;
  default_role_id?: string;
}

/** A role focus offered on first run and in the Guide Hub. */
export interface RoleSpec {
  id: string;
  label: LocalizedText;
  description: LocalizedText;
  layout_id: string;
  primary_panels: string[];
  welcome_tour_id?: string;
}

/** A common task listed in a panel's help drawer. */
export interface PanelTaskSpec {
  label: LocalizedText;
  action_id?: string;
  tour_id?: string;
  anchor_id?: string;
  terms: string[];
}

/** The four honest reasons an area is empty. */
export type EmptyStateKind =
  | 'not_configured'
  | 'no_data_yet'
  | 'filtered_empty'
  | 'permission_limited';

export const EMPTY_STATE_KINDS: readonly EmptyStateKind[] = [
  'not_configured',
  'no_data_yet',
  'filtered_empty',
  'permission_limited',
];

export interface EmptyStateSpec {
  title: LocalizedText;
  description: LocalizedText;
  primary_label?: LocalizedText;
  primary_action_id?: string;
  secondary_label?: LocalizedText;
  secondary_action_id?: string;
  guide_topic_id?: string;
}

export type EmptyStates = Record<EmptyStateKind, EmptyStateSpec>;

/** Contextual help for one panel. */
export interface PanelHelpSpec {
  id: string;
  title: LocalizedText;
  purpose: LocalizedText;
  common_tasks: PanelTaskSpec[];
  shortcuts: ShortcutSpec[];
  tour_ids: string[];
  empty_states?: Partial<Record<EmptyStateKind, EmptyStateSpec>>;
}

export type ChecklistKind = 'try' | 'learn' | 'check';

/** A starter task completed by a real action, event or panel visit. */
export interface ChecklistItemSpec {
  id: string;
  role_ids: string[];
  kind: ChecklistKind;
  title: LocalizedText;
  summary: LocalizedText;
  action_id?: string;
  tour_id?: string;
  panel_id?: string;
  complete_on_action?: string;
  complete_on_event?: string;
  complete_on_panel?: string;
}

export type StepKind = 'info' | 'action' | 'check';

export type TourInputKind = 'click' | 'type' | 'select' | 'press';

/**
 * One thing a person does to carry out an action step. The guide a person
 * sees ignores it; an unattended run of the tour performs it.
 *
 * - `click`: press the control named `target`.
 * - `type`: replace the text of the field named `target` with `value` (`""` clears it).
 * - `select`: pick the option labelled `value` in the select named `target`.
 * - `press`: press the keys in `value`, written as shortcuts are (`"Ctrl K"`).
 *
 * `target` is the control's accessible name in the manifest's `default_locale`.
 */
export interface TourInputSpec {
  kind: TourInputKind;
  target?: string;
  value?: string;
}

export interface TourStepSpec {
  id: string;
  kind: StepKind;
  anchor_id?: string;
  panel_id?: string;
  title: LocalizedText;
  body: LocalizedText;
  terms: string[];
  action_prompt?: LocalizedText;
  check_prompt?: LocalizedText;
  advance_on_action?: string;
  advance_on_event?: string;
  /** Skip the step when its control is not there. Defaults to `true`. */
  skip_if_unmounted: boolean;
  expected_event?: string;
  /** What a person does to carry the step out, in order. Only on an `action` step. */
  input: TourInputSpec[];
}

export interface TourSpec {
  id: string;
  role_ids: string[];
  title: LocalizedText;
  description: LocalizedText;
  /**
   * Runs the lesson in practice mode however it is started: the app's
   * `PracticeHook` blocks real jobs and everything changed is restored.
   */
  practice_allowed: boolean;
  /** The user journey the tour covers, from the application's own list. */
  journey_id?: string;
  /** The named fixture state an unattended run starts from. Absent means the default state. */
  start_state?: string;
  steps: TourStepSpec[];
}

/** A short "how do I...?" topic linked to a tour, anchor or action. */
export interface TopicSpec {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
  terms: string[];
  tour_id?: string;
  anchor_id?: string;
  action_id?: string;
  panel_ids: string[];
  role_ids: string[];
}

/** A conditional marker that stays dismissed once dismissed. */
export interface BeaconSpec {
  id: string;
  anchor_id: string;
  panel_id?: string;
  title: LocalizedText;
  body: LocalizedText;
  action_label?: LocalizedText;
  action_id?: string;
  tour_id?: string;
  show_when_event_missing?: string;
  show_on_first_run: boolean;
  role_ids: string[];
}

/** The complete guide for one application. */
export interface GuideManifest {
  schema_version: number;
  app_id: string;
  app_name: LocalizedText;
  default_locale: string;
  welcome: WelcomeSpec;
  roles: RoleSpec[];
  global_shortcuts: ShortcutSpec[];
  panels: PanelHelpSpec[];
  checklist: ChecklistItemSpec[];
  tours: TourSpec[];
  topics: TopicSpec[];
  beacons: BeaconSpec[];
  empty_states: EmptyStates;
}

type AlwaysRequired =
  | 'roles'
  | 'global_shortcuts'
  | 'panels'
  | 'checklist'
  | 'tours'
  | 'topics'
  | 'beacons'
  | 'steps';

type Defaulted<T> = {
  [K in keyof T]-?: K extends AlwaysRequired
    ? never
    : undefined extends T[K]
      ? never
      : T[K] extends readonly unknown[] | boolean
        ? K
        : never;
}[keyof T];

/**
 * The manifest as it may be written by hand: lists and flags that have a
 * default (`terms`, `role_ids`, `skip_if_unmounted`, ...) may be left out.
 */
export type Loose<T> = T extends readonly (infer U)[]
  ? Loose<U>[]
  : T extends object
    ? { [K in keyof T as K extends Defaulted<T> ? never : K]: Loose<T[K]> } & {
        [K in keyof T as K extends Defaulted<T> ? K : never]?: Loose<T[K]>;
      }
    : T;

export type GuideManifestInput = Loose<GuideManifest>;

/** A structural or referential problem in a manifest. */
export interface ManifestError {
  path: string;
  message: string;
}

/** Thrown by {@link parseManifest} when a manifest cannot be used. */
export class ManifestLoadError extends Error {
  readonly reason: 'json' | 'structure' | 'validation';
  readonly errors: ManifestError[];

  constructor(reason: 'json' | 'structure' | 'validation', errors: ManifestError[], detail = '') {
    const head =
      reason === 'json'
        ? `invalid guide manifest JSON: ${detail}`
        : `guide manifest failed ${reason} checks (${errors.length} error(s)):`;
    super([head, ...errors.map((e) => `  - ${e.path}: ${e.message}`)].join('\n'));
    this.name = 'ManifestLoadError';
    this.reason = reason;
    this.errors = errors;
  }
}

// ---------------------------------------------------------------------------
// Strict structural loading (unknown fields are errors; defaults are filled in).

type Field = { opt?: boolean; def?: () => unknown } & (
  | { t: 'string' | 'uint' | 'bool' | 'text' | 'strings' }
  | { t: 'enum'; values: readonly string[] }
  | { t: 'obj'; shape: Shape }
  | { t: 'list'; shape: Shape }
  | { t: 'map'; keys: readonly string[]; shape: Shape }
);
type Shape = Record<string, Field>;

const str: Field = { t: 'string' };
const text: Field = { t: 'text' };
const optStr: Field = { t: 'string', opt: true };
const optText: Field = { t: 'text', opt: true };
const strings: Field = { t: 'strings', def: () => [] };
const flag = (value: boolean): Field => ({ t: 'bool', def: () => value });
const list = (shape: Shape, defaulted = false): Field =>
  defaulted ? { t: 'list', shape, def: () => [] } : { t: 'list', shape };

const shortcutShape: Shape = { keys: str, description: text };
const emptyStateShape: Shape = {
  title: text,
  description: text,
  primary_label: optText,
  primary_action_id: optStr,
  secondary_label: optText,
  secondary_action_id: optStr,
  guide_topic_id: optStr,
};
const emptyState: Field = { t: 'obj', shape: emptyStateShape };
const stepShape: Shape = {
  id: str,
  kind: { t: 'enum', values: ['info', 'action', 'check'] },
  anchor_id: optStr,
  panel_id: optStr,
  title: text,
  body: text,
  terms: strings,
  action_prompt: optText,
  check_prompt: optText,
  advance_on_action: optStr,
  advance_on_event: optStr,
  skip_if_unmounted: flag(true),
  expected_event: optStr,
  input: list(
    {
      kind: { t: 'enum', values: ['click', 'type', 'select', 'press'] },
      target: optStr,
      value: optStr,
    },
    true,
  ),
};
const manifestShape: Shape = {
  schema_version: { t: 'uint' },
  app_id: str,
  app_name: text,
  default_locale: str,
  welcome: { t: 'obj', shape: { title: text, body: text, default_role_id: optStr } },
  roles: list({
    id: str,
    label: text,
    description: text,
    layout_id: str,
    primary_panels: strings,
    welcome_tour_id: optStr,
  }),
  global_shortcuts: list(shortcutShape),
  panels: list({
    id: str,
    title: text,
    purpose: text,
    common_tasks: list(
      { label: text, action_id: optStr, tour_id: optStr, anchor_id: optStr, terms: strings },
      true,
    ),
    shortcuts: list(shortcutShape, true),
    tour_ids: strings,
    empty_states: {
      t: 'map',
      keys: EMPTY_STATE_KINDS,
      shape: emptyStateShape,
      def: () => ({}),
    },
  }),
  checklist: list({
    id: str,
    role_ids: strings,
    kind: { t: 'enum', values: ['try', 'learn', 'check'] },
    title: text,
    summary: text,
    action_id: optStr,
    tour_id: optStr,
    panel_id: optStr,
    complete_on_action: optStr,
    complete_on_event: optStr,
    complete_on_panel: optStr,
  }),
  tours: list({
    id: str,
    role_ids: strings,
    title: text,
    description: text,
    practice_allowed: flag(false),
    journey_id: optStr,
    start_state: optStr,
    steps: list(stepShape),
  }),
  topics: list({
    id: str,
    question: text,
    answer: text,
    terms: strings,
    tour_id: optStr,
    anchor_id: optStr,
    action_id: optStr,
    panel_ids: strings,
    role_ids: strings,
  }),
  beacons: list({
    id: str,
    anchor_id: str,
    panel_id: optStr,
    title: text,
    body: text,
    action_label: optText,
    action_id: optStr,
    tour_id: optStr,
    show_when_event_missing: optStr,
    show_on_first_run: flag(false),
    role_ids: strings,
  }),
  empty_states: {
    t: 'obj',
    shape: {
      not_configured: emptyState,
      no_data_yet: emptyState,
      filtered_empty: emptyState,
      permission_limited: emptyState,
    },
  },
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function describe(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return `a ${typeof value}`;
}

function readObject(
  value: unknown,
  shape: Shape,
  path: string,
  errors: ManifestError[],
): Record<string, unknown> | undefined {
  if (!isPlainObject(value)) {
    errors.push({ path: path || '(root)', message: `expected an object, found ${describe(value)}` });
    return undefined;
  }
  const at = (key: string) => (path ? `${path}.${key}` : key);
  for (const key of Object.keys(value)) {
    if (!Object.hasOwn(shape, key)) {
      errors.push({ path: at(key), message: `unknown field '${key}'` });
    }
  }
  const out: Record<string, unknown> = {};
  for (const [key, field] of Object.entries(shape)) {
    const raw = value[key];
    if (raw === undefined || (raw === null && field.opt)) {
      if (field.opt) continue;
      if (field.def) {
        out[key] = field.def();
        continue;
      }
      errors.push({ path: at(key), message: `missing field '${key}'` });
      continue;
    }
    const read = readField(raw, field, at(key), errors);
    if (read !== undefined) out[key] = read;
  }
  return out;
}

function readField(raw: unknown, field: Field, path: string, errors: ManifestError[]): unknown {
  const fail = (expected: string) => {
    errors.push({ path, message: `expected ${expected}, found ${describe(raw)}` });
    return undefined;
  };
  switch (field.t) {
    case 'string':
      return typeof raw === 'string' ? raw : fail('a string');
    case 'bool':
      return typeof raw === 'boolean' ? raw : fail('a boolean');
    case 'uint':
      return typeof raw === 'number' && Number.isInteger(raw) && raw >= 0
        ? raw
        : fail('a non-negative integer');
    case 'enum':
      return typeof raw === 'string' && field.values.includes(raw)
        ? raw
        : fail(`one of ${field.values.map((v) => `'${v}'`).join(', ')}`);
    case 'strings': {
      if (!Array.isArray(raw) || raw.some((item) => typeof item !== 'string')) {
        return fail('an array of strings');
      }
      return [...raw];
    }
    case 'text': {
      if (!isPlainObject(raw) || Object.values(raw).some((v) => typeof v !== 'string')) {
        return fail('an object of locale to string');
      }
      return { ...raw };
    }
    case 'obj':
      return readObject(raw, field.shape, path, errors);
    case 'list': {
      if (!Array.isArray(raw)) return fail('an array');
      return raw
        .map((item, i) => readObject(item, field.shape, `${path}[${i}]`, errors))
        .filter((item) => item !== undefined);
    }
    case 'map': {
      if (!isPlainObject(raw)) return fail('an object');
      const out: Record<string, unknown> = {};
      for (const [key, value] of Object.entries(raw)) {
        if (!field.keys.includes(key)) {
          errors.push({ path: `${path}.${key}`, message: `unknown key '${key}'` });
          continue;
        }
        const read = readObject(value, field.shape, `${path}.${key}`, errors);
        if (read !== undefined) out[key] = read;
      }
      return out;
    }
  }
}

/**
 * Loads a manifest from a JSON string or an already parsed value.
 *
 * Loading is strict: unknown fields, wrong types and missing required fields
 * are errors, as are the problems {@link validateManifest} reports. Fields
 * with a default are filled in. Throws {@link ManifestLoadError}.
 */
export function parseManifest(source: string | unknown): GuideManifest {
  let value: unknown = source;
  if (typeof source === 'string') {
    try {
      value = JSON.parse(source);
    } catch (error) {
      throw new ManifestLoadError('json', [], error instanceof Error ? error.message : String(error));
    }
  }
  const errors: ManifestError[] = [];
  const read = readObject(value, manifestShape, '', errors);
  if (!read || errors.length > 0) throw new ManifestLoadError('structure', errors);
  const manifest = read as unknown as GuideManifest;
  const invalid = validateManifest(manifest);
  if (invalid.length > 0) throw new ManifestLoadError('validation', invalid);
  return manifest;
}

/** Type-checked way to write a manifest in TypeScript. Same checks as {@link parseManifest}. */
export function defineManifest(manifest: GuideManifestInput): GuideManifest {
  return parseManifest(manifest);
}

// ---------------------------------------------------------------------------
// Lookups.

export const findRole = (m: GuideManifest, id: string) => m.roles.find((r) => r.id === id);
export const findPanel = (m: GuideManifest, id: string) => m.panels.find((p) => p.id === id);
export const findTour = (m: GuideManifest, id: string) => m.tours.find((t) => t.id === id);
export const findTopic = (m: GuideManifest, id: string) => m.topics.find((t) => t.id === id);
export const findBeacon = (m: GuideManifest, id: string) => m.beacons.find((b) => b.id === id);
export const findChecklistItem = (m: GuideManifest, id: string) =>
  m.checklist.find((c) => c.id === id);

/** Every event the manifest waits for, with where it is named. */
export function eventReferences(m: GuideManifest): { context: string; eventId: string }[] {
  const out: { context: string; eventId: string }[] = [];
  for (const item of m.checklist) {
    if (item.complete_on_event !== undefined) {
      out.push({ context: `checklist '${item.id}'`, eventId: item.complete_on_event });
    }
  }
  for (const tour of m.tours) {
    for (const step of tour.steps) {
      for (const eventId of [step.advance_on_event, step.expected_event]) {
        if (eventId !== undefined) {
          out.push({ context: `tour '${tour.id}'.step '${step.id}'`, eventId });
        }
      }
    }
  }
  for (const beacon of m.beacons) {
    if (beacon.show_when_event_missing !== undefined) {
      out.push({ context: `beacon '${beacon.id}'`, eventId: beacon.show_when_event_missing });
    }
  }
  return out;
}

/** Whether anything in the manifest waits for `eventId`. */
export function referencesEvent(m: GuideManifest, eventId: string): boolean {
  return eventReferences(m).some((ref) => ref.eventId === eventId);
}

/** The empty state for `kind`: the panel's own if it has one, else the general one. */
export function emptyStateSpec(
  m: GuideManifest,
  kind: EmptyStateKind,
  panelId?: string,
): EmptyStateSpec {
  const override = panelId ? findPanel(m, panelId)?.empty_states?.[kind] : undefined;
  return override ?? m.empty_states[kind];
}

// ---------------------------------------------------------------------------
// Validation.

/**
 * Checks localized text, id uniqueness, step rules and references between
 * parts of the manifest. Returns the problems found; an empty list means valid.
 */
export function validateManifest(m: GuideManifest): ManifestError[] {
  const errors: ManifestError[] = [];
  const push = (path: string, message: string) => errors.push({ path, message });

  const nonEmpty = (value: string, path: string) => {
    if (value.trim() === '') push(path, 'must not be empty');
  };
  const optNonEmpty = (value: string | undefined, path: string) => {
    if (value !== undefined) nonEmpty(value, path);
  };
  const localized = (value: LocalizedText, path: string) => {
    const entries = Object.entries(value);
    if (entries.length === 0) {
      push(path, 'localized text must have at least one locale entry');
      return;
    }
    for (const [locale, string] of entries) {
      if (locale.trim() === '') push(path, 'locale key must not be empty');
      if (string.trim() === '') push(`${path}.${locale}`, 'localized string must not be empty');
    }
  };
  const optLocalized = (value: LocalizedText | undefined, path: string) => {
    if (value !== undefined) localized(value, path);
  };
  const uniqueIds = (ids: string[], path: string): Set<string> => {
    const seen = new Set<string>();
    ids.forEach((id, i) => {
      if (id.trim() === '') push(`${path}[${i}].id`, 'id must not be empty');
      else if (seen.has(id)) push(`${path}[${i}].id`, `duplicate id '${id}'`);
      else seen.add(id);
    });
    return seen;
  };
  const ref = (id: string, known: Set<string>, path: string, kind: string) => {
    if (id.trim() === '') push(path, 'reference id must not be empty');
    else if (!known.has(id)) push(path, `unknown ${kind} id '${id}'`);
  };
  const optRef = (id: string | undefined, known: Set<string>, path: string, kind: string) => {
    if (id !== undefined) ref(id, known, path, kind);
  };

  if (m.schema_version !== GUIDE_SCHEMA_VERSION) {
    push(
      'schema_version',
      `unsupported schema_version ${m.schema_version} (expected ${GUIDE_SCHEMA_VERSION})`,
    );
  }
  nonEmpty(m.app_id, 'app_id');
  nonEmpty(m.default_locale, 'default_locale');
  localized(m.app_name, 'app_name');
  localized(m.welcome.title, 'welcome.title');
  localized(m.welcome.body, 'welcome.body');

  const roleIds = uniqueIds(m.roles.map((r) => r.id), 'roles');
  const panelIds = uniqueIds(m.panels.map((p) => p.id), 'panels');
  uniqueIds(m.checklist.map((c) => c.id), 'checklist');
  const tourIds = uniqueIds(m.tours.map((t) => t.id), 'tours');
  const topicIds = uniqueIds(m.topics.map((t) => t.id), 'topics');
  uniqueIds(m.beacons.map((b) => b.id), 'beacons');

  optRef(m.welcome.default_role_id, roleIds, 'welcome.default_role_id', 'role');

  const shortcut = (spec: ShortcutSpec, path: string) => {
    nonEmpty(spec.keys, `${path}.keys`);
    localized(spec.description, `${path}.description`);
  };
  const emptyStateCheck = (spec: EmptyStateSpec, path: string) => {
    localized(spec.title, `${path}.title`);
    localized(spec.description, `${path}.description`);
    optLocalized(spec.primary_label, `${path}.primary_label`);
    optNonEmpty(spec.primary_action_id, `${path}.primary_action_id`);
    if (spec.primary_action_id !== undefined && spec.primary_label === undefined) {
      push(`${path}.primary_label`, 'primary_action_id requires primary_label');
    }
    optLocalized(spec.secondary_label, `${path}.secondary_label`);
    optNonEmpty(spec.secondary_action_id, `${path}.secondary_action_id`);
    if (spec.secondary_action_id !== undefined && spec.secondary_label === undefined) {
      push(`${path}.secondary_label`, 'secondary_action_id requires secondary_label');
    }
    optRef(spec.guide_topic_id, topicIds, `${path}.guide_topic_id`, 'topic');
  };

  m.global_shortcuts.forEach((s, i) => shortcut(s, `global_shortcuts[${i}]`));

  m.roles.forEach((role, i) => {
    const p = `roles[${i}]`;
    localized(role.label, `${p}.label`);
    localized(role.description, `${p}.description`);
    nonEmpty(role.layout_id, `${p}.layout_id`);
    role.primary_panels.forEach((id, j) => ref(id, panelIds, `${p}.primary_panels[${j}]`, 'panel'));
    optRef(role.welcome_tour_id, tourIds, `${p}.welcome_tour_id`, 'tour');
  });

  m.panels.forEach((panel, i) => {
    const p = `panels[${i}]`;
    localized(panel.title, `${p}.title`);
    localized(panel.purpose, `${p}.purpose`);
    panel.common_tasks.forEach((task, j) => {
      const tp = `${p}.common_tasks[${j}]`;
      localized(task.label, `${tp}.label`);
      optRef(task.tour_id, tourIds, `${tp}.tour_id`, 'tour');
      optNonEmpty(task.action_id, `${tp}.action_id`);
      optNonEmpty(task.anchor_id, `${tp}.anchor_id`);
    });
    panel.shortcuts.forEach((s, j) => shortcut(s, `${p}.shortcuts[${j}]`));
    panel.tour_ids.forEach((id, j) => ref(id, tourIds, `${p}.tour_ids[${j}]`, 'tour'));
    for (const kind of EMPTY_STATE_KINDS) {
      const spec = panel.empty_states?.[kind];
      if (spec) emptyStateCheck(spec, `${p}.empty_states.${kind}`);
    }
  });

  m.checklist.forEach((item, i) => {
    const p = `checklist[${i}]`;
    localized(item.title, `${p}.title`);
    localized(item.summary, `${p}.summary`);
    item.role_ids.forEach((id, j) => ref(id, roleIds, `${p}.role_ids[${j}]`, 'role'));
    optRef(item.tour_id, tourIds, `${p}.tour_id`, 'tour');
    optRef(item.panel_id, panelIds, `${p}.panel_id`, 'panel');
    optRef(item.complete_on_panel, panelIds, `${p}.complete_on_panel`, 'panel');
    optNonEmpty(item.action_id, `${p}.action_id`);
    optNonEmpty(item.complete_on_action, `${p}.complete_on_action`);
    optNonEmpty(item.complete_on_event, `${p}.complete_on_event`);
  });

  m.tours.forEach((tour, i) => {
    const p = `tours[${i}]`;
    localized(tour.title, `${p}.title`);
    localized(tour.description, `${p}.description`);
    tour.role_ids.forEach((id, j) => ref(id, roleIds, `${p}.role_ids[${j}]`, 'role'));
    optNonEmpty(tour.journey_id, `${p}.journey_id`);
    optNonEmpty(tour.start_state, `${p}.start_state`);
    if (tour.steps.length === 0) push(`${p}.steps`, 'tour must contain at least one step');
    uniqueIds(tour.steps.map((s) => s.id), `${p}.steps`);
    tour.steps.forEach((step, j) => {
      const sp = `${p}.steps[${j}]`;
      localized(step.title, `${sp}.title`);
      localized(step.body, `${sp}.body`);
      optNonEmpty(step.anchor_id, `${sp}.anchor_id`);
      optRef(step.panel_id, panelIds, `${sp}.panel_id`, 'panel');
      optLocalized(step.action_prompt, `${sp}.action_prompt`);
      optLocalized(step.check_prompt, `${sp}.check_prompt`);
      optNonEmpty(step.advance_on_action, `${sp}.advance_on_action`);
      optNonEmpty(step.advance_on_event, `${sp}.advance_on_event`);
      optNonEmpty(step.expected_event, `${sp}.expected_event`);
      if (step.input.length > 0 && step.kind !== 'action') {
        push(`${sp}.input`, 'only an action step can carry input');
      }
      step.input.forEach((input, k) => {
        const ip = `${sp}.input[${k}]`;
        const needsTarget = input.kind !== 'press';
        const needsValue = input.kind !== 'click';
        for (const [name, needed] of [
          ['target', needsTarget],
          ['value', needsValue],
        ] as const) {
          const given = input[name];
          if (given === undefined) {
            if (needed) push(`${ip}.${name}`, `${input.kind} input must define ${name}`);
          } else if (!needed) {
            push(`${ip}.${name}`, `${input.kind} input takes no ${name}`);
          } else if (name === 'target' || input.kind !== 'type') {
            // Typing "" clears a field.
            nonEmpty(given, `${ip}.${name}`);
          }
        }
      });
      if (
        step.kind === 'action' &&
        step.advance_on_action === undefined &&
        step.advance_on_event === undefined
      ) {
        push(sp, 'action step must define advance_on_action or advance_on_event');
      }
      if (step.kind === 'check' && step.check_prompt === undefined) {
        push(`${sp}.check_prompt`, 'check step must define check_prompt');
      }
    });
  });

  m.topics.forEach((topic, i) => {
    const p = `topics[${i}]`;
    localized(topic.question, `${p}.question`);
    localized(topic.answer, `${p}.answer`);
    optRef(topic.tour_id, tourIds, `${p}.tour_id`, 'tour');
    optNonEmpty(topic.anchor_id, `${p}.anchor_id`);
    optNonEmpty(topic.action_id, `${p}.action_id`);
    topic.panel_ids.forEach((id, j) => ref(id, panelIds, `${p}.panel_ids[${j}]`, 'panel'));
    topic.role_ids.forEach((id, j) => ref(id, roleIds, `${p}.role_ids[${j}]`, 'role'));
  });

  m.beacons.forEach((beacon, i) => {
    const p = `beacons[${i}]`;
    nonEmpty(beacon.anchor_id, `${p}.anchor_id`);
    optRef(beacon.panel_id, panelIds, `${p}.panel_id`, 'panel');
    localized(beacon.title, `${p}.title`);
    localized(beacon.body, `${p}.body`);
    optLocalized(beacon.action_label, `${p}.action_label`);
    optNonEmpty(beacon.action_id, `${p}.action_id`);
    if (beacon.action_id !== undefined && beacon.action_label === undefined) {
      push(`${p}.action_label`, 'beacon with action_id must define action_label');
    }
    optRef(beacon.tour_id, tourIds, `${p}.tour_id`, 'tour');
    optNonEmpty(beacon.show_when_event_missing, `${p}.show_when_event_missing`);
    beacon.role_ids.forEach((id, j) => ref(id, roleIds, `${p}.role_ids[${j}]`, 'role'));
  });

  for (const kind of EMPTY_STATE_KINDS) {
    emptyStateCheck(m.empty_states[kind], `empty_states.${kind}`);
  }

  return errors;
}
