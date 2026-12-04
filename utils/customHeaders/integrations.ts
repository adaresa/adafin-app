import { LEGACY_SEERR_HEADERS_NAME } from "@/constants/Seerr";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { normalizeCustomHeaders } from "./normalize";
import {
  bumpCustomHeadersVersion,
  deleteSecureCustomHeaderValues,
  recreateLegacySecureValues,
  resolveCustomHeaderValues,
  secureCustomHeaderMetadata,
} from "./secureValues";
import type { HeaderConfig, HeaderSource, IntegrationKey } from "./types";

/** MMKV holds the source choice and header names only; values go to SecureStore. */
export const INTEGRATION_CONFIG_KEY_PREFIX = "custom_headers_config_";

const DEFAULT_CONFIG: HeaderConfig = { source: "none", customHeaders: [] };

let reportedCorruptHeaderConfig = false;

function configStorageKey(integrationKey: IntegrationKey): string {
  return `${INTEGRATION_CONFIG_KEY_PREFIX}${integrationKey}`;
}

function parseHeaderConfig(stored?: string): HeaderConfig {
  if (!stored) return { ...DEFAULT_CONFIG, customHeaders: [] };

  try {
    const parsed = JSON.parse(stored) as Partial<HeaderConfig>;
    const source: HeaderSource =
      parsed.source === "jellyfin" || parsed.source === "custom"
        ? parsed.source
        : "none";

    return {
      source,
      customHeaders: Array.isArray(parsed.customHeaders)
        ? parsed.customHeaders
        : [],
    };
  } catch (error) {
    // A silent fallback looks like a server outage; reported once per session,
    // as this runs on every request.
    if (!reportedCorruptHeaderConfig) {
      reportedCorruptHeaderConfig = true;
      writeErrorLog("Custom-header config failed to parse", error);
    }
    return { ...DEFAULT_CONFIG, customHeaders: [] };
  }
}

// Seerr headers filed under "jellyseerr" move on first use, values included:
// SecureStore values belong to the scope that wrote them.
function moveLegacySeerrHeaders(): void {
  const legacyKey = `${INTEGRATION_CONFIG_KEY_PREFIX}${LEGACY_SEERR_HEADERS_NAME}`;
  const legacy = storage.getString(legacyKey);
  if (legacy === undefined) return;

  const config = parseHeaderConfig(legacy);
  if (storage.getString(configStorageKey("seerr")) === undefined) {
    const customHeaders = secureCustomHeaderMetadata(
      "integration:seerr",
      resolveCustomHeaderValues(config.customHeaders),
      [],
    );
    storage.set(
      configStorageKey("seerr"),
      JSON.stringify({ source: config.source, customHeaders }),
    );
  }
  deleteSecureCustomHeaderValues(config.customHeaders);
  storage.remove(legacyKey);
}

export function updateIntegrationHeaderConfig(
  integrationKey: IntegrationKey,
  config: HeaderConfig,
): void {
  if (integrationKey === "seerr") moveLegacySeerrHeaders();
  const previousConfig = parseHeaderConfig(
    storage.getString(configStorageKey(integrationKey)),
  );
  // `config` holds the typed values; re-reading SecureStore would discard the edit.
  const customHeaders = secureCustomHeaderMetadata(
    `integration:${integrationKey}`,
    config.customHeaders,
    previousConfig.customHeaders,
  );

  storage.set(
    configStorageKey(integrationKey),
    JSON.stringify({ source: config.source, customHeaders }),
  );
  bumpCustomHeadersVersion();
}

export function getIntegrationHeaderConfig(
  integrationKey: IntegrationKey,
): HeaderConfig {
  if (integrationKey === "seerr") moveLegacySeerrHeaders();
  const config = parseHeaderConfig(
    storage.getString(configStorageKey(integrationKey)),
  );

  return {
    source: config.source,
    customHeaders: resolveCustomHeaderValues(config.customHeaders),
  };
}

const INTEGRATION_KEYS: IntegrationKey[] = ["seerr", "streamystats", "marlin"];

// Run at startup; see recreateLegacySecureValues. Old-name Seerr headers are
// left to moveLegacySeerrHeaders.
export function makeIntegrationHeadersReadableWhileLocked(): void {
  try {
    for (const integrationKey of INTEGRATION_KEYS) {
      const stored = storage.getString(configStorageKey(integrationKey));
      if (stored === undefined) continue;

      const config = parseHeaderConfig(stored);
      const moved = recreateLegacySecureValues(
        `integration:${integrationKey}`,
        config.customHeaders,
      );
      if (!moved) continue;

      storage.set(
        configStorageKey(integrationKey),
        JSON.stringify({ source: config.source, customHeaders: moved.headers }),
      );
      deleteSecureCustomHeaderValues(moved.replaced);
    }
  } catch (error) {
    writeErrorLog("Moving the integration header values failed", error);
  }
}

/** The Jellyfin server's headers (same proxy), the integration's own, or none. */
export function resolveIntegrationHeaders(
  config: HeaderConfig,
  jellyfinHeaders: () => Record<string, string>,
): Record<string, string> {
  if (config.source === "jellyfin") return jellyfinHeaders();
  if (config.source === "custom") {
    return normalizeCustomHeaders(config.customHeaders);
  }
  return {};
}
