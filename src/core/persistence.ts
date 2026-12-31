// Private learning-progress persistence.
//
// Privacy invariant: only learning state is stored (first-run flag, selected
// role, show-everything toggle, completed tour and checklist ids, dismissed
// beacon ids, seen event ids). Search queries, file names, document content
// and free text are never stored.

/** Default namespace the guide keeps its progress in. */
export const GUIDE_PREF_NAMESPACE = 'onboarding.guide';
/** Version of the stored record. */
export const GUIDE_PREF_VERSION = 1;

const KEY_FIRST_RUN_SEEN = 'first_run_seen';
const KEY_ACTIVE_ROLE_ID = 'active_role_id';
const KEY_SHOW_EVERYTHING = 'show_everything';
const KEY_COMPLETED_TOURS = 'completed_tours';
const KEY_COMPLETED_CHECKLIST = 'completed_checklist';
const KEY_DISMISSED_BEACONS = 'dismissed_beacons';
const KEY_SEEN_EVENTS = 'seen_events';

/** Every key the guide writes or removes. Nothing else is touched. */
export const GUIDE_PREF_KEYS: readonly string[] = [
  KEY_FIRST_RUN_SEEN,
  KEY_ACTIVE_ROLE_ID,
  KEY_SHOW_EVERYTHING,
  KEY_COMPLETED_TOURS,
  KEY_COMPLETED_CHECKLIST,
  KEY_DISMISSED_BEACONS,
  KEY_SEEN_EVENTS,
];

export type GuideStoreValue = string | number | boolean;
export type GuideStoreValues = Record<string, GuideStoreValue>;

/**
 * Where progress is kept: flat key/value records under a namespace and
 * version. Implement it over your own settings storage to keep guide progress
 * beside, but apart from, user settings.
 */
export interface GuideStore {
  read(namespace: string, version: number): GuideStoreValues;
  write(namespace: string, version: number, values: GuideStoreValues): void;
}

/** In-memory store, for tests and for apps that do not keep progress. */
export class MemoryGuideStore implements GuideStore {
  private records = new Map<string, GuideStoreValues>();

  read(namespace: string, version: number): GuideStoreValues {
    return { ...this.records.get(`${namespace}@${version}`) };
  }

  write(namespace: string, version: number, values: GuideStoreValues): void {
    this.records.set(`${namespace}@${version}`, { ...values });
  }
}

/**
 * Store over `localStorage` (or any `Storage`). Each namespace is one JSON
 * item named `<prefix><namespace>@<version>`. Storage failures (private mode,
 * quota) are swallowed: the guide then simply does not remember.
 */
export function localStorageGuideStore(storage?: Storage, prefix = ''): GuideStore {
  const resolve = (): Storage | undefined => {
    if (storage) return storage;
    try {
      return typeof localStorage === 'undefined' ? undefined : localStorage;
    } catch {
      return undefined;
    }
  };
  const itemKey = (namespace: string, version: number) => `${prefix}${namespace}@${version}`;
  return {
    read(namespace, version) {
      try {
        const raw = resolve()?.getItem(itemKey(namespace, version));
        const parsed: unknown = raw ? JSON.parse(raw) : undefined;
        if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
        const out: GuideStoreValues = {};
        for (const [key, value] of Object.entries(parsed)) {
          if (['string', 'number', 'boolean'].includes(typeof value)) {
            out[key] = value as GuideStoreValue;
          }
        }
        return out;
      } catch {
        return {};
      }
    },
    write(namespace, version, values) {
      try {
        resolve()?.setItem(itemKey(namespace, version), JSON.stringify(values));
      } catch {
        // Not remembered; the guide still works for this visit.
      }
    },
  };
}

/** Private learning progress. Holds ids only, never free text. */
export interface GuideProgress {
  firstRunSeen: boolean;
  activeRoleId?: string;
  showEverything: boolean;
  completedTours: Set<string>;
  completedChecklist: Set<string>;
  dismissedBeacons: Set<string>;
  seenEvents: Set<string>;
}

export function emptyProgress(): GuideProgress {
  return {
    firstRunSeen: false,
    activeRoleId: undefined,
    showEverything: false,
    completedTours: new Set(),
    completedChecklist: new Set(),
    dismissedBeacons: new Set(),
    seenEvents: new Set(),
  };
}

export function cloneProgress(progress: GuideProgress): GuideProgress {
  return {
    firstRunSeen: progress.firstRunSeen,
    activeRoleId: progress.activeRoleId,
    showEverything: progress.showEverything,
    completedTours: new Set(progress.completedTours),
    completedChecklist: new Set(progress.completedChecklist),
    dismissedBeacons: new Set(progress.dismissedBeacons),
    seenEvents: new Set(progress.seenEvents),
  };
}

/** A {@link GuideStore} scoped to the guide's own keys. */
export class GuidePersistence {
  constructor(
    private readonly store: GuideStore,
    readonly namespace: string = GUIDE_PREF_NAMESPACE,
    readonly version: number = GUIDE_PREF_VERSION,
  ) {}

  load(): GuideProgress {
    return loadGuideProgress(this.store, this.namespace, this.version);
  }

  save(progress: GuideProgress): void {
    saveGuideProgress(this.store, progress, this.namespace, this.version);
  }

  reset(): void {
    resetGuideProgress(this.store, this.namespace, this.version);
  }
}

/** Reads progress. Unknown keys are ignored. */
export function loadGuideProgress(
  store: GuideStore,
  namespace: string = GUIDE_PREF_NAMESPACE,
  version: number = GUIDE_PREF_VERSION,
): GuideProgress {
  const values = store.read(namespace, version);
  const progress = emptyProgress();
  if (typeof values[KEY_FIRST_RUN_SEEN] === 'boolean') {
    progress.firstRunSeen = values[KEY_FIRST_RUN_SEEN];
  }
  const role = values[KEY_ACTIVE_ROLE_ID];
  if (typeof role === 'string' && role.trim() !== '') progress.activeRoleId = role;
  if (typeof values[KEY_SHOW_EVERYTHING] === 'boolean') {
    progress.showEverything = values[KEY_SHOW_EVERYTHING];
  }
  progress.completedTours = readSet(values, KEY_COMPLETED_TOURS);
  progress.completedChecklist = readSet(values, KEY_COMPLETED_CHECKLIST);
  progress.dismissedBeacons = readSet(values, KEY_DISMISSED_BEACONS);
  progress.seenEvents = readSet(values, KEY_SEEN_EVENTS);
  return progress;
}

/** Writes only the guide's keys, keeping any other key in the namespace. */
export function saveGuideProgress(
  store: GuideStore,
  progress: GuideProgress,
  namespace: string = GUIDE_PREF_NAMESPACE,
  version: number = GUIDE_PREF_VERSION,
): void {
  let values: GuideStoreValues;
  try {
    values = { ...store.read(namespace, version) };
  } catch {
    values = {};
  }
  values[KEY_FIRST_RUN_SEEN] = progress.firstRunSeen;
  if (progress.activeRoleId && progress.activeRoleId.trim() !== '') {
    values[KEY_ACTIVE_ROLE_ID] = progress.activeRoleId;
  } else {
    delete values[KEY_ACTIVE_ROLE_ID];
  }
  values[KEY_SHOW_EVERYTHING] = progress.showEverything;
  values[KEY_COMPLETED_TOURS] = writeSet(progress.completedTours);
  values[KEY_COMPLETED_CHECKLIST] = writeSet(progress.completedChecklist);
  values[KEY_DISMISSED_BEACONS] = writeSet(progress.dismissedBeacons);
  values[KEY_SEEN_EVENTS] = writeSet(progress.seenEvents);
  store.write(namespace, version, values);
}

/** Removes only the guide's keys. Other namespaces and keys are left alone. */
export function resetGuideProgress(
  store: GuideStore,
  namespace: string = GUIDE_PREF_NAMESPACE,
  version: number = GUIDE_PREF_VERSION,
): void {
  const values = { ...store.read(namespace, version) };
  let changed = false;
  for (const key of GUIDE_PREF_KEYS) {
    if (Object.hasOwn(values, key)) {
      delete values[key];
      changed = true;
    }
  }
  if (changed) store.write(namespace, version, values);
}

function readSet(values: GuideStoreValues, key: string): Set<string> {
  const raw = values[key];
  if (typeof raw !== 'string') return new Set();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((item): item is string => typeof item === 'string'));
  } catch {
    return new Set();
  }
}

function writeSet(set: Set<string>): string {
  return JSON.stringify([...set].sort());
}
