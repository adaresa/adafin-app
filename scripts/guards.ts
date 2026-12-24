/**
 * Adafin's guards (`bun run guards`, in `bun run test` and CI). Each section
 * below is one check; the run fails with every problem found.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ADAFIN_CLIENT_NAME } from "../constants/Identity";
import { buildLicenseDocument, serialize } from "./licenses";

const ROOT = join(import.meta.dir, "..");
const problems: string[] = [];

const readJson = (path: string) =>
  JSON.parse(readFileSync(join(ROOT, path), "utf8"));

// No @sentry package imported, required, mocked, or back in package.json or the plugins.

const SOURCE_FILE = /\.(c|m)?(j|t)sx?$/;
const SENTRY_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bjest\.(?:mock|requireActual|requireMock|createMockFromModule)\s*(?:<[^>]*>)?\s*\(\s*)["'`]@sentry\//;

// expo-router bundles its own React Navigation: a hook imported from the
// "@react-navigation/*" packages finds no navigator and throws on render.
// Type-only imports are harmless.
const OUR_CODE = /^(design\/|features\/|app\/\(auth\)\/\(tabs\)\/\(manhwa\)\/)/;
const NAVIGATION_IMPORT =
  /^(?!\s*import\s+type\b).*(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["'`]@react-navigation\//;

// NativeWind drops `className` silently outside tailwind.config.js's `content`.
// A browser's file has its classes from a CSS module instead.
const UNSTYLED = /^design\/(?!.*\.web\.).*\.[jt]sx$/;
const CLASS_NAME = /\bclassName\s*=/;

// The accent is set once, in design/tailwind-colors.json; a copy of it as hex or
// rgb, or of a purple from before that, would keep the old colour when it changes.
const PALETTE_USER =
  /^(app|components|constants|design|features|hooks|providers|utils)\/(?!.*\.test\.).*\.tsx?$/;
const OLD_ACCENTS = [
  "9333EA",
  "9334E9",
  "C084FC",
  "7C3AED",
  "8B5CF6",
  "A78BFA",
];
const ACCENTS = [
  ...Object.values<string>(readJson("design/tailwind-colors.json").accent).map(
    (hex) => hex.slice(1),
  ),
  ...OLD_ACCENTS,
];
const rgbPattern = (hex: string) =>
  [0, 2, 4]
    .map((at) => Number.parseInt(hex.slice(at, at + 2), 16))
    .join("\\s*,\\s*");
const ACCENT_COPY = new RegExp(
  `#(${ACCENTS.join("|")})|rgba?\\(\\s*(${ACCENTS.map(rgbPattern).join("|")})\\b`,
  "i",
);

const allFiles = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { cwd: ROOT, encoding: "utf8" },
)
  .split("\n")
  .filter(Boolean);
const files = allFiles.filter((file) => SOURCE_FILE.test(file));

// Push tokens are minted per Expo project, so Streamyfin's project ID may not
// appear anywhere, comments and docs included. Built from parts so this file
// passes its own check.
const UPSTREAM_EXPO_PROJECT = [
  "e79219d1",
  "797f",
  "4fbe",
  "9fa1",
  "cfd360690a68",
].join("-");

// The capital-F spelling may not appear as a word anywhere; identifiers that
// contain it, and the Swift file name, are not words. Built from parts so this
// file passes its own check.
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
    if (PALETTE_USER.test(file) && ACCENT_COPY.test(line)) {
      problems.push(
        `${file}:${index + 1}: a copy of the accent; use tide.accent, tide.accentText or an accent-* class`,
      );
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

// No English string shown to users says "Streamyfin".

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

// No identity field in app.json or eas.json carries Streamyfin's values.

/** Streamyfin's identity values; none may appear in an identity field. */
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

// The server's subtitle policy matches the client name exactly (constants/Identity.ts).
if (expo.name !== APP_NAME) {
  problems.push(`app.json expo.name: "${expo.name}", expected "${APP_NAME}"`);
}
if (ADAFIN_CLIENT_NAME !== APP_NAME) {
  problems.push(
    `constants/Identity.ts ADAFIN_CLIENT_NAME: "${ADAFIN_CLIENT_NAME}", expected "${APP_NAME}"`,
  );
}

if (expo.ios?.bundleIdentifier !== "com.kvaus.adafin") {
  problems.push(
    `app.json expo.ios.bundleIdentifier: "${expo.ios?.bundleIdentifier}", expected "com.kvaus.adafin"`,
  );
}

// The About screen's licence list must match node_modules.

const LICENSES_FILE = "features/about/licenses.generated.json";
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

if (problems.length > 0) {
  console.error(`Guards failed (${problems.length}):`);
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}
console.log("Guards passed.");
