/**
 * Builds the app for a browser into `dist/web`, or the folder given:
 *   bun scripts/web-build.ts [folder]
 * It works only where it is served: below `/adafin/web/app` on a Jellyfin
 * server, where the plugin puts it, or below WEB_BASE_PATH.
 *
 * Not a package.json script: those are part of the native fingerprint, so a new
 * one would keep over-the-air updates from the phones until their next build.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = resolve(import.meta.dir, "..");
const output = resolve(process.argv[2] ?? join(ROOT, "dist/web"));

/** What a first visit downloads before anything shows, gzipped. A new phone-only package shows up here. */
const FIRST_LOAD_LIMIT_KB = 1500;

// The subtitle renderers run as workers, which have to be files of their own.
const LIBASS = "node_modules/@jellyfin/libass-wasm/dist/js";
mkdirSync(join(ROOT, "public/libass"), { recursive: true });
for (const file of [
  "default.woff2",
  "subtitles-octopus-worker.js",
  "subtitles-octopus-worker.wasm",
]) {
  cpSync(join(ROOT, LIBASS, file), join(ROOT, "public/libass", file));
}

mkdirSync(join(ROOT, "public/libpgs"), { recursive: true });
cpSync(
  join(ROOT, "node_modules/libpgs/dist/libpgs.worker.js"),
  join(ROOT, "public/libpgs/libpgs.worker.js"),
);

const base = process.env.WEB_BASE_PATH ?? "/adafin/web/app";
rmSync(output, { recursive: true, force: true });
execFileSync(
  "bunx",
  ["expo", "export", "--platform", "web", "--output-dir", output],
  {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, EXPO_TV: "0", WEB_BASE_PATH: base },
  },
);

const page = readFileSync(join(output, "index.html"), "utf8");
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map(([, src]) =>
  src.slice(base.length),
);
if (scripts.length === 0) throw new Error("The page loads no script");
const kilobytes = Math.round(
  scripts.reduce(
    (sum, src) => sum + gzipSync(readFileSync(join(output, src))).length,
    0,
  ) / 1024,
);
console.log(
  `First load: ${kilobytes} kB gzipped (limit ${FIRST_LOAD_LIMIT_KB} kB)`,
);
if (kilobytes > FIRST_LOAD_LIMIT_KB) {
  throw new Error("The first load is over its limit");
}
