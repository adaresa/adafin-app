import * as SecureStore from "expo-secure-store";
import { atom } from "jotai";
import { Platform } from "react-native";
import { store } from "@/utils/store";
import type { CustomHeader } from "./types";

// iOS can launch the app on a locked phone, where a default-accessibility item
// throws on read. Applies only when an item is created, not on overwrite.
const WRITE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

// The prefix records whether an item was created with WRITE_OPTIONS (current)
// or before them (legacy), which SecureStore cannot be asked.
const CUSTOM_HEADER_VALUE_KEY_PREFIX = "header_value_";
const LEGACY_VALUE_KEY_PREFIX = "custom_header_value_";

// Bumped on every header write so long-lived clients rebuild without a restart.
export const customHeadersVersionAtom = atom(0);

export function bumpCustomHeadersVersion(): void {
  store.set(customHeadersVersionAtom, (version) => version + 1);
}

// URL-safe base64 for SecureStore keys; UTF-8 first, as btoa throws past Latin-1.
function encodeStorageKey(input: string): string {
  const utf8 = encodeURIComponent(input).replace(/%([0-9A-F]{2})/gi, (_, hex) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );

  return btoa(utf8).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function customHeaderValueKey(scope: string, index: number): string {
  return `${CUSTOM_HEADER_VALUE_KEY_PREFIX}${encodeStorageKey(scope)}_${index}`;
}

/** Guards against one scope reusing (and later deleting) another scope's key. */
function secureValueKeyScopeMatches(
  scope: string,
  secureValueKey: string,
): boolean {
  const prefix = [CUSTOM_HEADER_VALUE_KEY_PREFIX, LEGACY_VALUE_KEY_PREFIX].find(
    (candidate) => secureValueKey.startsWith(candidate),
  );
  if (prefix === undefined) return false;

  const encodedScope = encodeStorageKey(scope);
  const keySuffix = secureValueKey.slice(prefix.length);
  const separatorIndex = keySuffix.lastIndexOf("_");

  return (
    separatorIndex > -1 && keySuffix.slice(0, separatorIndex) === encodedScope
  );
}

/** Persisted JSON is user-editable state from an older build — validate it. */
export function isStoredCustomHeader(header: unknown): header is CustomHeader {
  if (!header || typeof header !== "object") return false;
  const candidate = header as CustomHeader;

  return (
    typeof candidate.key === "string" &&
    typeof candidate.value === "string" &&
    typeof candidate.enabled === "boolean" &&
    (typeof candidate.secureValueKey === "string" ||
      candidate.secureValueKey === undefined) &&
    (typeof candidate.presetId === "string" || candidate.presetId === undefined)
  );
}

// SecureStore deletes are async and keys are deterministic, so a stale delete
// could wipe a newer write; the write is repeated once the delete settles.
const pendingDeletes = new Map<string, Promise<void>>();

function deleteSecureValue(key: string): void {
  const deletion = SecureStore.deleteItemAsync(key)
    .catch(() => undefined)
    .then(() => {
      if (pendingDeletes.get(key) === deletion) pendingDeletes.delete(key);
    });

  pendingDeletes.set(key, deletion);
}

function writeSecureValue(key: string, value: string): void {
  SecureStore.setItem(key, value, WRITE_OPTIONS);

  const deletion = pendingDeletes.get(key);
  if (deletion) {
    void deletion.then(() => {
      SecureStore.setItem(key, value, WRITE_OPTIONS);
    });
  }
}

function getSecureHeaderValue(header: CustomHeader): string {
  if (!header.secureValueKey) return header.value;
  return SecureStore.getItem(header.secureValueKey) ?? "";
}

/** Fills in the SecureStore-backed values for display or request injection. */
export function resolveCustomHeaderValues(
  headers: CustomHeader[],
): CustomHeader[] {
  return headers.filter(isStoredCustomHeader).map((header) => ({
    ...header,
    value: getSecureHeaderValue(header),
  }));
}

/**
 * Writes the values to SecureStore and returns the MMKV metadata (empty values).
 * `headers` must carry real values, never metadata rows from storage, or the
 * stored values are overwritten with empty strings.
 */
export function secureCustomHeaderMetadata(
  scope: string,
  headers: CustomHeader[],
  previousHeaders: CustomHeader[] = [],
): CustomHeader[] {
  const retainedKeys = new Set(
    headers
      .map((header) => header.secureValueKey)
      .filter((key): key is string => Boolean(key)),
  );
  const nextKeys = new Set<string>();
  let nextGeneratedIndex = 0;

  const allocateSecureValueKey = () => {
    let secureValueKey: string;
    do {
      secureValueKey = customHeaderValueKey(scope, nextGeneratedIndex);
      nextGeneratedIndex += 1;
    } while (retainedKeys.has(secureValueKey) || nextKeys.has(secureValueKey));
    return secureValueKey;
  };

  const canReuseSecureValueKey = (secureValueKey: string) =>
    secureValueKeyScopeMatches(scope, secureValueKey) &&
    !nextKeys.has(secureValueKey);

  const metadata = headers.map((header) => {
    const secureValueKey =
      header.secureValueKey && canReuseSecureValueKey(header.secureValueKey)
        ? header.secureValueKey
        : allocateSecureValueKey();
    nextKeys.add(secureValueKey);
    writeSecureValue(secureValueKey, header.value);

    return {
      key: header.key,
      value: "",
      enabled: header.enabled,
      secureValueKey,
      presetId: header.presetId,
    };
  });

  for (const header of previousHeaders.filter(isStoredCustomHeader)) {
    if (header.secureValueKey && !nextKeys.has(header.secureValueKey)) {
      deleteSecureValue(header.secureValueKey);
    }
  }

  return metadata;
}

/** Drops the SecureStore values behind header metadata that is being discarded. */
export function deleteSecureCustomHeaderValues(headers: CustomHeader[]): void {
  for (const header of headers.filter(isStoredCustomHeader)) {
    if (header.secureValueKey) {
      deleteSecureValue(header.secureValueKey);
    }
  }
}

/**
 * iOS only: re-creates legacy-key values under new keys so they read on a locked
 * phone. The caller persists the new rows before deleting the replaced ones, so
 * a row always points at a value; an unreadable value is retried next time.
 */
export function recreateLegacySecureValues(
  scope: string,
  headers: CustomHeader[],
): { headers: CustomHeader[]; replaced: CustomHeader[] } | null {
  if (Platform.OS !== "ios") return null;

  const takenKeys = new Set(
    headers.filter(isStoredCustomHeader).map((header) => header.secureValueKey),
  );
  const replaced: CustomHeader[] = [];
  let nextIndex = 0;

  const recreated = headers.map((header) => {
    if (!isStoredCustomHeader(header)) return header;
    const legacyKey = header.secureValueKey;
    if (!legacyKey?.startsWith(LEGACY_VALUE_KEY_PREFIX)) return header;

    try {
      const value = SecureStore.getItem(legacyKey);
      if (value === null) return header;

      // A leftover item from an interrupted run is ours to overwrite.
      let secureValueKey: string;
      do {
        secureValueKey = customHeaderValueKey(scope, nextIndex);
        nextIndex += 1;
      } while (takenKeys.has(secureValueKey));

      writeSecureValue(secureValueKey, value);
      if (SecureStore.getItem(secureValueKey) !== value) return header;

      takenKeys.add(secureValueKey);
      replaced.push(header);
      return { ...header, secureValueKey };
    } catch {
      return header;
    }
  });

  return replaced.length > 0 ? { headers: recreated, replaced } : null;
}
