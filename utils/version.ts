import * as Application from "expo-application";
import Constants from "expo-constants";

export const APP_VERSION = Application.nativeApplicationVersion ?? "unknown";

/** Injected by `app.config.ts` into `extra.build`. */
export interface BuildMeta {
  commit?: string | null;
  branch?: string | null;
  profile?: string | null;
  runNumber?: string | null;
  builtAt?: string | null;
}

export interface VersionInfo {
  version: string | null;
  build: string | null;
  commit: string | null;
  branch: string | null;
  /** EAS build profile, null for local. */
  profile: string | null;
  runNumber: string | null;
  isDev: boolean;
  isProduction: boolean;
  display: string;
}

/**
 * Dev: `version · branch · commit`; CI and preview: `version · commit · #run`;
 * production: `version` only (TestFlight already shows the build number).
 */
export function getVersionInfo(): VersionInfo {
  // A dev build's native expo-constants can be out of sync with the JS.
  const read = <T>(fn: () => T): T | null => {
    try {
      return fn() ?? null;
    } catch {
      return null;
    }
  };

  const version = read(() => Application.nativeApplicationVersion);
  const build = read(() => Application.nativeBuildVersion);
  const meta = (read(() => Constants.expoConfig?.extra?.build) ??
    {}) as Partial<Record<keyof BuildMeta, unknown>>;
  // Expo serializes a null in the app config as `{}`.
  const text = (value: unknown) =>
    typeof value === "string" && value !== "" ? value : null;
  const commit = text(meta.commit);
  const branch = text(meta.branch);
  const profile = text(meta.profile);
  const runNumber = text(meta.runNumber);
  const isDev = __DEV__ === true;
  const isProduction =
    typeof profile === "string" && profile.startsWith("production");

  let display: string;
  if (isDev) {
    display = [version ?? "dev", branch, commit].filter(Boolean).join(" · ");
  } else if (isProduction) {
    display = version ?? build ?? "N/A";
  } else {
    display =
      [version, commit, runNumber && `#${runNumber}`]
        .filter(Boolean)
        .join(" · ") || "N/A";
  }

  return {
    version,
    build,
    commit,
    branch,
    profile,
    runNumber,
    isDev,
    isProduction,
    display,
  };
}
