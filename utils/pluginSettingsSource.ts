/**
 * `v1/config/resolved` is what applies to this caller (everyone, then groups,
 * then the account; an admin's answer keeps credentials, so redact before
 * logging). `config` is what the server stores, raw for an admin because the
 * admin pages save what they load. No published plugin serves the first yet.
 */
import { RESOLVED_SETTINGS_RETRY_MS } from "@/constants/Plugin";
import type { PluginLockableSettings } from "@/utils/atoms/settings";
import { isPlainObject, markExpectedError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";

export const RESOLVED_SETTINGS_PATH = "/Streamyfin/v1/config/resolved";

export const LEGACY_CONFIG_PATH = "/Streamyfin/config";

/** Narrow so tests need no full `Api`. */
export interface PluginSettingsReader {
  basePath: string;
  pluginGet<T>(
    url: string,
  ): Promise<{ data: T; status?: number; headers?: Record<string, unknown> }>;
}

const isMissingRoute = (error: unknown): boolean =>
  (error as { response?: { status?: number } } | undefined)?.response
    ?.status === 404;

export const WITHOUT_RESOLVED_ROUTE_KEY = "pluginSettings.withoutResolvedRoute";

/** By server address, when to ask the resolved route again; kept across launches and sign-ins. */
const withoutResolvedRoute = {
  read(): Record<string, number> {
    try {
      const stored = storage.getString(WITHOUT_RESOLVED_ROUTE_KEY);
      const parsed: unknown = stored ? JSON.parse(stored) : {};
      return isPlainObject(parsed) ? (parsed as Record<string, number>) : {};
    } catch {
      return {};
    }
  },
  get(basePath: string): number | undefined {
    const retryAt = this.read()[basePath];
    return typeof retryAt === "number" ? retryAt : undefined;
  },
  set(basePath: string, retryAt: number) {
    const now = Date.now();
    const kept = Object.fromEntries(
      Object.entries(this.read()).filter(
        ([, at]) => typeof at === "number" && at > now,
      ),
    );
    storage.set(
      WITHOUT_RESOLVED_ROUTE_KEY,
      JSON.stringify({ ...kept, [basePath]: retryAt }),
    );
  },
};

/** Something in front of the server answered: the user's network, so expected; never log the body. */
const notThePluginsAnswer = (
  message: string,
  route: string,
  answer: { status?: number; headers?: Record<string, unknown> },
): Error => {
  writeErrorLog(
    `${message}: ${route} answered ${answer.status ?? "?"}, ${String(answer.headers?.["content-type"] ?? "no content type")}`,
  );
  return markExpectedError(new Error(message));
};

const CONFIG_KEYS: ReadonlySet<string> = new Set([
  "settings",
  "notifications",
  "other",
]);

/** Blocks whose entries carry the locks (readIntegrationBlocks). */
const KNOWN_BLOCKS: ReadonlySet<string> = new Set(["seerr"]);

/**
 * A portal page or JSON error read as policy would drop every lock, so a
 * non-empty map must hold a setting or known block; unknown entries are skipped.
 * The plugin omits a null `value`: a locked "no cap" is `{ locked: true }`.
 */
const settingsMapOf = (value: unknown): PluginLockableSettings | undefined => {
  if (!isPlainObject(value)) {
    return undefined;
  }
  const entries = Object.entries(value);
  const read = entries.filter(
    ([key, entry]) =>
      isPlainObject(entry) &&
      (KNOWN_BLOCKS.has(key) || typeof entry.locked === "boolean"),
  );
  if (entries.length > 0 && read.length === 0) {
    return undefined;
  }
  return Object.fromEntries(read) as PluginLockableSettings;
};

/**
 * `undefined` only when the server says there is no policy (no plugin, or no
 * settings block). Anything else throws: unreachable must not look like no plugin.
 */
export const readPluginSettings = async (
  api: PluginSettingsReader,
): Promise<PluginLockableSettings | undefined> => {
  const asksResolved =
    (withoutResolvedRoute.get(api.basePath) ?? 0) <= Date.now();
  if (asksResolved) {
    try {
      const answer = await api.pluginGet<unknown>(RESOLVED_SETTINGS_PATH);
      const map = settingsMapOf(answer.data);
      if (!map) {
        throw notThePluginsAnswer(
          "The resolved plugin settings are not a settings map",
          RESOLVED_SETTINGS_PATH,
          answer,
        );
      }
      return map;
    } catch (error) {
      // Only a missing route means an older plugin; anything else fails there too.
      if (!isMissingRoute(error)) {
        throw error;
      }
    }
  }

  // Remembered only once the stored route answered too: a restarting server's
  // proxy answers 404 for everything.
  const older = () => {
    if (asksResolved) {
      withoutResolvedRoute.set(
        api.basePath,
        Date.now() + RESOLVED_SETTINGS_RETRY_MS,
      );
    }
  };
  try {
    const answer = await api.pluginGet<unknown>(LEGACY_CONFIG_PATH);
    const { data } = answer;
    if (!isPlainObject(data)) {
      throw notThePluginsAnswer(
        "The plugin configuration is not an object",
        LEGACY_CONFIG_PATH,
        answer,
      );
    }
    // Saved without its settings block: nothing to apply, if it is the plugin's.
    const { settings } = data;
    if (settings == null) {
      if (!Object.keys(data).every((key) => CONFIG_KEYS.has(key))) {
        throw notThePluginsAnswer(
          "The plugin configuration is not the plugin's",
          LEGACY_CONFIG_PATH,
          answer,
        );
      }
      older();
      return undefined;
    }
    const map = settingsMapOf(settings);
    if (!map) {
      throw notThePluginsAnswer(
        "The plugin configuration's settings are not a settings map",
        LEGACY_CONFIG_PATH,
        answer,
      );
    }
    older();
    return map;
  } catch (error) {
    if (!isMissingRoute(error)) {
      throw error;
    }
    older();
    return undefined;
  }
};
