/**
 * Builds the About screen's licence list (`features/about/licenses.generated.json`)
 * from what is installed. Sources: the closure of package.json `dependencies`
 * (dev and optional ones left out: optional ones are per-machine tool builds
 * that would break `--check`), `features/about/nativeComponents.json`,
 * `features/about/fonts.json`, and a CocoaPods acknowledgements plist when
 * given. The output is deterministic so `--check` can compare it with the
 * committed copy.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

type LicenseSource = "npm" | "native" | "font" | "cocoapods";

export interface LicensedComponent {
  name: string;
  version: string | null;
  /** SPDX expression or the package's own words, "UNKNOWN" when it has none. */
  license: string;
  source: LicenseSource;
  url: string | null;
  /** Key into `texts`, null when the package ships no licence file. */
  textId: string | null;
}

export interface LicenseDocument {
  schema: 1;
  /** Adafin's own licence (`LICENSE.txt`, MPL-2.0), a key into `texts`. */
  appTextId: string;
  components: LicensedComponent[];
  texts: Record<string, string>;
}

interface PackageJson {
  name?: string;
  version?: string;
  license?: unknown;
  licenses?: unknown;
  repository?: unknown;
  homepage?: unknown;
  dependencies?: Record<string, string>;
}

interface NativeComponent {
  name: string;
  version?: string;
  license: string;
  url?: string;
  /** Copyright lines shown above the licence text (fonts carry their own). */
  notice?: string;
  textFiles: string[];
}

/** Licence and notice files a package ships, in the order they are shown. */
const LICENSE_FILE = /^(licen[cs]e|copying)([-._].*)?$/i;
const NOTICE_FILE = /^notice([-._].*)?$/i;

const normalizeText = (text: string) =>
  `${text.replace(/\r\n?/g, "\n").replace(/^﻿/, "").trim()}\n`;

export const textId = (text: string) =>
  createHash("sha256").update(text).digest("hex").slice(0, 12);

const readJson = (file: string): PackageJson =>
  JSON.parse(readFileSync(file, "utf8")) as PackageJson;

export const licenseOf = (pkg: PackageJson): string => {
  const one = (value: unknown): string | null => {
    if (typeof value === "string" && value.trim()) return value.trim();
    if (value && typeof value === "object" && "type" in value) {
      const type = (value as { type?: unknown }).type;
      if (typeof type === "string" && type.trim()) return type.trim();
    }
    return null;
  };
  const single = one(pkg.license);
  if (single) return single;
  if (Array.isArray(pkg.licenses)) {
    const all = pkg.licenses.map(one).filter((v): v is string => v !== null);
    if (all.length === 1) return all[0];
    if (all.length > 1) return `(${all.join(" OR ")})`;
  }
  return "UNKNOWN";
};

export const urlOf = (pkg: PackageJson): string | null => {
  const raw =
    typeof pkg.repository === "string"
      ? pkg.repository
      : pkg.repository && typeof pkg.repository === "object"
        ? (pkg.repository as { url?: unknown }).url
        : undefined;
  if (typeof raw === "string" && raw.trim()) {
    let url = raw.trim();
    const shorthand = url.match(/^(github|gitlab|bitbucket):(.+)$/);
    if (shorthand) {
      const host = { github: "github.com", gitlab: "gitlab.com" }[
        shorthand[1] as "github" | "gitlab"
      ];
      url = `https://${host ?? "bitbucket.org"}/${shorthand[2]}`;
    } else if (/^[\w.-]+\/[\w.-]+$/.test(url)) {
      url = `https://github.com/${url}`;
    }
    url = url
      .replace(/^git\+/, "")
      .replace(/^git:\/\//, "https://")
      .replace(/^ssh:\/\/git@/, "https://")
      .replace(/^git@([^:]+):/, "https://$1/")
      .replace(/\.git$/, "");
    if (/^https?:\/\//.test(url)) return url;
  }
  return typeof pkg.homepage === "string" && /^https?:\/\//.test(pkg.homepage)
    ? pkg.homepage
    : null;
};

const licenseTextIn = (dir: string): string | null => {
  let entries: string[];
  try {
    entries = readdirSync(dir).sort();
  } catch {
    return null;
  }
  const files = [
    ...entries.filter((name) => LICENSE_FILE.test(name)),
    ...entries.filter((name) => NOTICE_FILE.test(name)),
  ].filter((name) => {
    try {
      return readFileSync(path.join(dir, name)).length > 0;
    } catch {
      // A directory such as `license/`, or an unreadable entry.
      return false;
    }
  });
  if (files.length === 0) return null;
  return normalizeText(
    files
      .map((name) => readFileSync(path.join(dir, name), "utf8").trim())
      .join("\n\n"),
  );
};

// Resolved the way Node does: the nearest `node_modules` up to the root.
const resolvePackageDir = (
  name: string,
  fromDir: string,
  rootDir: string,
): string | null => {
  let dir = fromDir;
  for (;;) {
    const candidate = path.join(dir, "node_modules", name);
    if (existsSync(path.join(candidate, "package.json"))) return candidate;
    if (path.resolve(dir) === path.resolve(rootDir)) return null;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
};

// A dependency that is not installed is an error: a silently short list is
// what this script exists to prevent.
const collectNpmPackages = (rootDir: string) => {
  const root = readJson(path.join(rootDir, "package.json"));
  const seen = new Map<string, { dir: string; pkg: PackageJson }>();
  const missing: string[] = [];
  const queue = Object.keys(root.dependencies ?? {}).map((name) => ({
    name,
    from: rootDir,
  }));
  while (queue.length > 0) {
    const { name, from } = queue.shift()!;
    const dir = resolvePackageDir(name, from, rootDir);
    if (!dir) {
      missing.push(`${name} (from ${path.relative(rootDir, from) || "."})`);
      continue;
    }
    const key = path.resolve(dir);
    if (seen.has(key)) continue;
    const pkg = readJson(path.join(dir, "package.json"));
    seen.set(key, { dir, pkg });
    for (const dep of Object.keys(pkg.dependencies ?? {})) {
      queue.push({ name: dep, from: dir });
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Dependencies not installed, run \`bun i\`:\n  ${missing.join("\n  ")}`,
    );
  }
  return [...seen.values()];
};

interface PodAcknowledgement {
  name: string;
  license: string;
  text: string | null;
}

const decodeXml = (value: string) =>
  value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) =>
      String.fromCodePoint(Number.parseInt(code, 16)),
    )
    .replace(/&amp;/g, "&");

// Each `PreferenceSpecifiers` group with a `Title`, minus CocoaPods' header
// and footer.
export const parsePodAcknowledgements = (
  plist: string,
): PodAcknowledgement[] => {
  const pods: PodAcknowledgement[] = [];
  for (const [, body] of plist.matchAll(/<dict>([\s\S]*?)<\/dict>/g)) {
    const fields = new Map<string, string>();
    for (const [, key, value] of body.matchAll(
      /<key>([^<]*)<\/key>\s*<string>([\s\S]*?)<\/string>/g,
    )) {
      fields.set(key, decodeXml(value));
    }
    const title = fields.get("Title");
    if (!title || title === "Acknowledgements") continue;
    if (!fields.has("License") && !fields.has("FooterText")) continue;
    const text = fields.get("FooterText");
    pods.push({
      name: title,
      license: fields.get("License")?.trim() || "UNKNOWN",
      text: text?.trim() ? normalizeText(text) : null,
    });
  }
  return pods;
};

const byName = (a: LicensedComponent, b: LicensedComponent) =>
  a.name.localeCompare(b.name, "en") ||
  (a.version ?? "").localeCompare(b.version ?? "", "en");

export interface BuildOptions {
  rootDir: string;
  podsPlist?: string | null;
}

export const buildLicenseDocument = ({
  rootDir,
  podsPlist,
}: BuildOptions): LicenseDocument => {
  const texts: Record<string, string> = {};
  const keep = (text: string | null): string | null => {
    if (!text) return null;
    const id = textId(text);
    texts[id] = text;
    return id;
  };

  const npm: LicensedComponent[] = collectNpmPackages(rootDir).map(
    ({ dir, pkg }) => ({
      name: pkg.name ?? path.basename(dir),
      version: pkg.version ?? null,
      license: licenseOf(pkg),
      source: "npm",
      url: urlOf(pkg),
      textId: keep(licenseTextIn(dir)),
    }),
  );
  // The same name and version installed twice (nested copies) is one entry.
  const unique = new Map(
    npm.map((component) => [
      `${component.name}@${component.version}`,
      component,
    ]),
  );

  // A hand-kept list: the player's libraries, then the bundled fonts.
  const listed = (file: string, source: LicenseSource): LicensedComponent[] =>
    (
      JSON.parse(
        readFileSync(path.join(rootDir, file), "utf8"),
      ) as NativeComponent[]
    ).map((component) => ({
      name: component.name,
      version: component.version ?? null,
      license: component.license,
      source,
      url: component.url ?? null,
      textId: keep(
        normalizeText(
          [
            ...(component.notice ? [component.notice] : []),
            ...component.textFiles.map((file) =>
              readFileSync(path.join(rootDir, file), "utf8").trim(),
            ),
          ].join("\n\n"),
        ),
      ),
    }));
  const native = listed("features/about/nativeComponents.json", "native");
  const fonts = listed("features/about/fonts.json", "font");

  const pods: LicensedComponent[] = podsPlist
    ? parsePodAcknowledgements(podsPlist).map((pod) => ({
        name: pod.name,
        version: null,
        license: pod.license,
        source: "cocoapods",
        url: null,
        textId: keep(pod.text),
      }))
    : [];

  const appTextId = keep(
    normalizeText(readFileSync(path.join(rootDir, "LICENSE.txt"), "utf8")),
  )!;

  return {
    schema: 1,
    appTextId,
    components: [
      // The hand-kept lists keep their authored order: the player first.
      ...native,
      ...fonts,
      ...[...unique.values()].sort(byName),
      ...pods.sort(byName),
    ],
    texts: Object.fromEntries(
      Object.entries(texts).sort(([a], [b]) => a.localeCompare(b, "en")),
    ),
  };
};

export const serialize = (document: LicenseDocument) =>
  `${JSON.stringify(document, null, 1)}\n`;

// Every target's acknowledgements, merged: the extension's pods ship too.
const readPodAcknowledgements = (rootDir: string): string | null => {
  const supportFiles = path.join(rootDir, "ios/Pods/Target Support Files");
  if (!existsSync(supportFiles)) return null;
  const plists = readdirSync(supportFiles)
    .filter((dir) => dir.startsWith("Pods-"))
    .map((dir) => path.join(supportFiles, dir, `${dir}-acknowledgements.plist`))
    .filter((file) => existsSync(file));
  return plists.length > 0
    ? plists.map((file) => readFileSync(file, "utf8")).join("\n")
    : null;
};

/**
 * What `bun run licenses` does. `check` compares with the committed file
 * (ignoring pods, which exist only on a Mac); otherwise it writes the file,
 * and with `requirePods` fails rather than write a list without the pods.
 */
export const generateLicenses = ({
  rootDir,
  check = false,
  requirePods = false,
}: {
  rootDir: string;
  check?: boolean;
  requirePods?: boolean;
}): { ok: boolean; message: string } => {
  const output = path.join(rootDir, "features/about/licenses.generated.json");
  const relative = path.relative(rootDir, output);
  const document = buildLicenseDocument({
    rootDir,
    podsPlist: check ? null : readPodAcknowledgements(rootDir),
  });
  const serialized = serialize(document);

  if (check) {
    const current = existsSync(output) ? readFileSync(output, "utf8") : "";
    return current.replace(/\r\n/g, "\n") === serialized
      ? { ok: true, message: `${relative} is up to date.` }
      : {
          ok: false,
          message: `${relative} is out of date: run \`bun scripts/generate-licenses.ts\` and commit it.`,
        };
  }

  const pods = document.components.filter(
    (c) => c.source === "cocoapods",
  ).length;
  if (requirePods && pods === 0) {
    return {
      ok: false,
      message:
        "No pods found in ios/Pods: run this after `pod install`. The licence list was not written.",
    };
  }
  writeFileSync(output, serialized);
  return {
    ok: true,
    message: `Wrote ${relative}: ${document.components.length} components (${pods} pods), ${Object.keys(document.texts).length} distinct licence texts, ${(serialized.length / 1024).toFixed(0)} KiB.`,
  };
};
