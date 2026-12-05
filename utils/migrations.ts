import { MAX_BITRATE_KEY } from "@/constants/Bitrate";
import { LOGS_STORAGE_KEY } from "@/constants/Logs";
import {
  MANHWA_ACCESS_STORAGE_KEY,
  MANHWA_DOWNLOADS_PURGE_STORAGE_KEY,
  MANHWA_DOWNLOADS_STORAGE_KEY,
  MANHWA_KNOWN_PLACES_STORAGE_KEY,
  MANHWA_PROGRESS_STORAGE_KEY,
} from "@/constants/Manhwa";
import {
  LEGACY_SEERR_COOKIES_STORAGE_KEY,
  LEGACY_SEERR_USER_STORAGE_KEY,
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";
import { AUTO_BITRATE } from "@/utils/bitrate";
import { isPlainObject } from "@/utils/errors";
import { writeErrorLog, writeInfoLog } from "@/utils/log";
import { redactStoredLog } from "@/utils/logStorage";
import { storage } from "@/utils/mmkv";
import { SETTINGS_KEY } from "@/utils/storedSettings";

/**
 * MMKV migrations, run once each above `storageSchemaVersion`; fresh installs
 * are stamped at the latest. Append only: never renumber or edit a released
 * one. Keep `run` synchronous and idempotent: a later failure reruns it.
 */
const SCHEMA_VERSION_KEY = "storageSchemaVersion";

export interface MigrationStorage {
  getNumber: (key: string) => number | undefined;
  getString: (key: string) => string | undefined;
  getAllKeys: () => string[];
  set: (key: string, value: boolean | number | string) => void;
  remove: (key: string) => void;
}

interface Migration {
  version: number;
  /** Shown in the app log when it runs. */
  description: string;
  run: (store: MigrationStorage) => void;
}

// An unreadable blob is left alone: failing here would hold back every later
// migration, and the settings report it on load.
const readStoredObject = (
  store: MigrationStorage,
  key: string,
): Record<string, unknown> | undefined => {
  const stored = store.getString(key);
  if (stored === undefined) return undefined;
  try {
    const value: unknown = JSON.parse(stored);
    return isPlainObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
};

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    description:
      "clear hasShownIntro so existing users see the intro again, now that it carries the crash-reporting opt-out",
    run: (store) => {
      store.remove("hasShownIntro");
    },
  },
  // No 2: an install stamped at 3 would never run it.
  {
    version: 3,
    description:
      "move the Seerr session from the keys it had when Seerr was called Jellyseerr",
    run: (store) => {
      for (const [legacy, current] of [
        [LEGACY_SEERR_USER_STORAGE_KEY, SEERR_USER_STORAGE_KEY],
        [LEGACY_SEERR_COOKIES_STORAGE_KEY, SEERR_COOKIES_STORAGE_KEY],
      ] as const) {
        const stored = store.getString(legacy);
        if (stored !== undefined && store.getString(current) === undefined) {
          store.set(current, stored);
        }
        store.remove(legacy);
      }
    },
  },
  {
    version: 4,
    description:
      "redact credentials from the app log, where the iOS player wrote access tokens inside subtitle URLs",
    run: (store) => {
      const stored = store.getString(LOGS_STORAGE_KEY);
      if (stored === undefined) return;
      const redacted = redactStoredLog(stored);
      if (redacted === undefined) {
        store.remove(LOGS_STORAGE_KEY);
      } else {
        store.set(LOGS_STORAGE_KEY, redacted);
      }
    },
  },
  {
    version: 5,
    description:
      "move the default quality from Max, the default until now, to Auto, the new one",
    run: (store) => {
      const settings = readStoredObject(store, SETTINGS_KEY);
      const quality = settings?.defaultBitrate as { key?: unknown } | undefined;
      // Defaults are backfilled on any save, so a stored Max cannot be told from
      // one nobody picked: all move. Locked plugin values win anyway.
      if (!settings || quality?.key !== MAX_BITRATE_KEY) return;
      settings.defaultBitrate = AUTO_BITRATE;
      store.set(SETTINGS_KEY, JSON.stringify(settings));
    },
  },
  {
    version: 6,
    description:
      "drop the bridge's manhwa data, now that manhwa comes from the Adafin plugin with other ids: queued reads, downloads, known places and the cached queries",
    run: (store) => {
      for (const key of [
        MANHWA_PROGRESS_STORAGE_KEY,
        MANHWA_DOWNLOADS_STORAGE_KEY,
        MANHWA_KNOWN_PLACES_STORAGE_KEY,
        MANHWA_ACCESS_STORAGE_KEY,
        // The persisted query cache (TanStack's default key); it is only a cache.
        "REACT_QUERY_OFFLINE_CACHE",
      ]) {
        store.remove(key);
      }
      // The downloads' files are deleted at the next sign-in.
      store.set(MANHWA_DOWNLOADS_PURGE_STORAGE_KEY, true);
    },
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS.reduce(
  (latest, migration) => Math.max(latest, migration.version),
  0,
);

// Trustworthy only because @/utils/bootstrap runs before any module writes.
const isFreshInstall = (store: MigrationStorage) =>
  store.getAllKeys().length === 0;

/** Called only from `@/utils/bootstrap`, the first module the app evaluates. */
export function runStorageMigrations(store: MigrationStorage = storage): void {
  try {
    const applied = store.getNumber(SCHEMA_VERSION_KEY) ?? 0;
    if (applied >= LATEST_SCHEMA_VERSION) return;

    if (applied === 0 && isFreshInstall(store)) {
      store.set(SCHEMA_VERSION_KEY, LATEST_SCHEMA_VERSION);
      return;
    }

    const pending = MIGRATIONS.filter((m) => m.version > applied).sort(
      (a, b) => a.version - b.version,
    );

    let reached = applied;
    for (const migration of pending) {
      try {
        migration.run(store);
      } catch (error) {
        // Stop: the rest must not run on unprepared data. The version stays, so
        // the next launch retries.
        writeErrorLog(`Storage migration ${migration.version} failed`, error);
        break;
      }
      reached = migration.version;
      writeInfoLog(
        `Storage migration ${migration.version} applied: ${migration.description}`,
      );
    }

    if (reached > applied) store.set(SCHEMA_VERSION_KEY, reached);
  } catch (error) {
    writeErrorLog("Storage migrations could not run", error);
  }
}
