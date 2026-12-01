/**
 * Adafin fork checks, run in CI as `bun run fork:check` (FORK.md). Fails when:
 * - an `@sentry` package is imported, required or mocked again, or comes back
 *   into package.json or the Expo plugins;
 * - our code (`adafin/`, the Manhwa routes) imports a `@react-navigation`
 *   package instead of expo-router's bundled copy;
 * - a component in `adafin/` uses `className`, which NativeWind drops there;
 * - an English string shown to users says "Streamyfin";
 * - the app's name is spelled the old way (capital F) anywhere, or the
 *   display name or Jellyfin client name is not "Adafin";
 * - an identity field in app.json or eas.json still carries upstream's
 *   name, bundle identifier, Apple team, App Store app or EAS project, or
 *   any file names upstream's Expo project (push tokens are minted for it);
 * - the About screen's licence list no longer matches node_modules.
 *
 * Comments, type names and internal identifiers may keep upstream's name:
 * renaming them would turn every upstream merge into conflicts.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADAFIN_CLIENT_NAME } from "../identity";
import { buildLicenseDocument, serialize } from "./licenses";

const ROOT = join(import.meta.dir, "..", "..");
const problems: string[] = [];

const readJson = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"));

// --- Sentry ----------------------------------------------------------------

const SOURCE_FILE = /\.(c|m)?(j|t)sx?$/;
const SENTRY_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bjest\.(?:mock|requireActual|requireMock|createMockFromModule)\s*(?:<[^>]*>)?\s*\(\s*)["'`]@sentry\//;

// --- React Navigation (our code only) ------------------------------------------
// expo-router 58 bundles its own copy of React Navigation. A hook imported from
// the "@react-navigation/*" packages reads their context, which no navigator
// provides, and throws "Couldn't find a navigation object" on render: the
// Manhwa tab crashed on open that way. Type-only imports are harmless.
const OUR_CODE = /^(adafin\/|app\/\(auth\)\/\(tabs\)\/\(manhwa\)\/)/;
const NAVIGATION_IMPORT =
  /^(?!\s*import\s+type\b).*(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]@react-navigation\//;

// --- NativeWind (adafin/ only) -------------------------------------------------
// NativeWind 2 compiles `className` only in files under tailwind.config.js's
// `content` (app/ and components/). Anywhere else it is dropped without a
// warning: the Manhwa grid lost its layout that way.
const UNSTYLED = /^adafin\/.*\.[jt]sx$/;
const CLASS_NAME = /\bclassName\s*=/;

const allFiles = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { cwd: ROOT, encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean);
const files = allFiles.filter((file) => SOURCE_FILE.test(file));

// --- Upstream's Expo project (any file) ----------------------------------------
// Push tokens are minted for an Expo project: with upstream's ID hard-coded, an
// Adafin install registered its token under Streamyfin's project. The ID now
// comes from app.json (expo.extra.eas.projectId) at runtime and must not come
// back as a literal anywhere, comments and docs included. Assembled from parts
// so this file does not trip its own check.
const UPSTREAM_EXPO_PROJECT = [
  "e79219d1",
  "797f",
  "4fbe",
  "9fa1",
  "cfd360690a68",
].join("-");

// --- The app's name ------------------------------------------------------------
// The name is written "Adafin" (decided 2026-12-01). The earlier spelling with a
// capital F may not come back as a word anywhere, comments and docs included, so
// it cannot reach a screen, a purpose string or the client name either. Code
// identifiers that merely contain it (`useAdaFinSession`, the Swift
// `AdaFinIdentifiers`, the `AdaFinFileAttributes` module) are not words and
// stay, as does the file name `AdaFin.swift`. Assembled from parts so this file
// does not trip its own check.
const OLD_SPELLING = new RegExp(`\\b${"Ada"}${"Fin"}\\b(?!\\.swift)`);
const APP_NAME = "Adafin";

for (const file of allFiles) {
  let text: string;
  try {
    text = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue; // deleted in the working tree, or a directory entry
  }
  if (text.includes("\0")) continue; // binary
  text.split("\n").forEach((line, index) => {
    if (line.toLowerCase().includes(UPSTREAM_EXPO_PROJECT)) {
      problems.push(`${file}:${index + 1}: upstream's Expo project ID`);
    }
    if (OLD_SPELLING.test(line)) {
      problems.push(`${file}:${index + 1}: write the app's name "${APP_NAME}"`);
    }
  });
}

for (const file of files) {
  let text: string;
  try {
    text = readFileSync(join(ROOT, file), "utf8");
  } catch {
    continue; // deleted in the working tree
  }
  const ours = OUR_CODE.test(file);
  text.split("\n").forEach((line, index) => {
    if (SENTRY_IMPORT.test(line)) {
      problems.push(`${file}:${index + 1}: imports @sentry`);
    }
    if (UNSTYLED.test(file) && CLASS_NAME.test(line)) {
      problems.push(
        `${file}:${index + 1}: className outside Tailwind's content globs is dropped; use style`,
      );
    }
    if (ours && NAVIGATION_IMPORT.test(line)) {
      problems.push(
        `${file}:${index + 1}: imports @react-navigation; use expo-router's export`,
      );
    }
  });
}

const pkg = readJson("package.json");
for (const section of [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
]) {
  for (const name of Object.keys(pkg[section] ?? {})) {
    if (name.startsWith("@sentry/")) {
      problems.push(`package.json ${section}: ${name}`);
    }
  }
}

const { expo } = readJson("app.json");
for (const plugin of expo.plugins ?? []) {
  const name = Array.isArray(plugin) ? plugin[0] : plugin;
  if (typeof name === "string" && name.startsWith("@sentry/")) {
    problems.push(`app.json plugins: ${name}`);
  }
}

// --- English strings ---------------------------------------------------------

const UPSTREAM_NAME = /streamyfin/i;

const walkStrings = (
  value: unknown,
  path: string,
  visit: (path: string, text: string) => void,
) => {
  if (typeof value === "string") {
    visit(path, value);
  } else if (value !== null && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      walkStrings(child, path ? `${path}.${key}` : key, visit);
    }
  }
};

walkStrings(readJson("translations/en.json"), "", (path, text) => {
  if (UPSTREAM_NAME.test(text)) {
    problems.push(`translations/en.json ${path}: "${text}"`);
  }
});

walkStrings(expo.ios?.infoPlist ?? {}, "expo.ios.infoPlist", (path, text) => {
  if (UPSTREAM_NAME.test(text)) {
    problems.push(`app.json ${path}: "${text}"`);
  }
});

// --- Identity ----------------------------------------------------------------

/** Upstream's identity values; none may appear in an identity field. */
const UPSTREAM_IDENTITY = new RegExp(
  `streamyfin|fredrikburmester|MWD5K362T8|6593660679|${UPSTREAM_EXPO_PROJECT}`,
  "i",
);

const identityFields: Record<string, unknown> = {
  "app.json expo.name": expo.name,
  "app.json expo.slug": expo.slug,
  "app.json expo.scheme": expo.scheme,
  "app.json expo.owner": expo.owner,
  "app.json expo.ios.bundleIdentifier": expo.ios?.bundleIdentifier,
  "app.json expo.ios.appleTeamId": expo.ios?.appleTeamId,
  "app.json expo.android.package": expo.android?.package,
  "app.json expo.extra.eas.projectId": expo.extra?.eas?.projectId,
  "app.json expo.updates.url": expo.updates?.url,
};

const eas = readJson("eas.json");
for (const [profile, submit] of Object.entries<Record<string, unknown>>(
  eas.submit ?? {},
)) {
  walkStrings(submit, `eas.json submit.${profile}`, (path, text) => {
    identityFields[path] = text;
  });
}

for (const [field, value] of Object.entries(identityFields)) {
  if (typeof value === "string" && UPSTREAM_IDENTITY.test(value)) {
    problems.push(`${field}: "${value}" is upstream's`);
  }
}

// The Jellyfin server's subtitle policy matches the client name exactly, so a
// change here is a server change too (adafin/identity.ts).
if (expo.name !== APP_NAME) {
  problems.push(`app.json expo.name: "${expo.name}", expected "${APP_NAME}"`);
}
if (ADAFIN_CLIENT_NAME !== APP_NAME) {
  problems.push(
    `adafin/identity.ts ADAFIN_CLIENT_NAME: "${ADAFIN_CLIENT_NAME}", expected "${APP_NAME}"`,
  );
}

if (expo.ios?.bundleIdentifier !== "com.kvaus.adafin") {
  problems.push(
    `app.json expo.ios.bundleIdentifier: "${expo.ios?.bundleIdentifier}", expected "com.kvaus.adafin"`,
  );
}

// --- Licences ------------------------------------------------------------------
// The About screen's licence list is generated from node_modules. A dependency
// added, removed or bumped (an upstream merge, most often) leaves it stale.

const LICENSES_FILE = "adafin/about/licenses.generated.json";
try {
  const expected = serialize(buildLicenseDocument({ rootDir: ROOT }));
  const current = readFileSync(join(ROOT, LICENSES_FILE), "utf8");
  if (current.replace(/\r\n/g, "\n") !== expected) {
    problems.push(
      `${LICENSES_FILE} is out of date: run \`bun run licenses\` and commit it`,
    );
  }
} catch (error) {
  problems.push(`${LICENSES_FILE}: ${(error as Error).message}`);
}

// --- Report --------------------------------------------------------------------

if (problems.length > 0) {
  console.error(`Fork check failed (${problems.length}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  console.error("See FORK.md.");
  process.exit(1);
}
console.log("Fork check passed.");
