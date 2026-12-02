/**
 * Writes `features/about/licenses.generated.json`, the licence list behind
 * Settings → About → Open-source licences (see `licenses.ts`).
 *
 *   bun run licenses                                  write it
 *   bun adafin/scripts/generate-licenses.ts --check   fail if it is stale
 *
 * `bun run guards` runs the same staleness check.
 *
 * The committed file covers npm packages and `features/about/nativeComponents.json`.
 * On an iOS build, after `pod install` (EAS runs `eas-build-post-install` then),
 * it also picks up every pod from CocoaPods' acknowledgements, so the shipped
 * list names the native libraries too. `--check` ignores the pods: they exist
 * only on a Mac with an `ios/` folder.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildLicenseDocument, serialize } from "./licenses";

const ROOT = path.join(import.meta.dir, "..", "..");
const OUTPUT = path.join(ROOT, "features/about/licenses.generated.json");
const SUPPORT_FILES = path.join(ROOT, "ios/Pods/Target Support Files");

/** Every target's acknowledgements, merged: the extension's pods ship too. */
const readPodAcknowledgements = (): string | null => {
  if (!existsSync(SUPPORT_FILES)) return null;
  const plists = readdirSync(SUPPORT_FILES)
    .filter((dir) => dir.startsWith("Pods-"))
    .map((dir) =>
      path.join(SUPPORT_FILES, dir, `${dir}-acknowledgements.plist`),
    )
    .filter((file) => existsSync(file));
  return plists.length > 0
    ? plists.map((file) => readFileSync(file, "utf8")).join("\n")
    : null;
};

const check = process.argv.includes("--check");
const document = buildLicenseDocument({
  rootDir: ROOT,
  podsPlist: check ? null : readPodAcknowledgements(),
});
const output = serialize(document);
const relative = path.relative(ROOT, OUTPUT);

if (check) {
  const current = existsSync(OUTPUT) ? readFileSync(OUTPUT, "utf8") : "";
  if (current.replace(/\r\n/g, "\n") !== output) {
    console.error(
      `${relative} is out of date: run \`bun adafin/scripts/generate-licenses.ts\` and commit it.`,
    );
    process.exit(1);
  }
  console.log(`${relative} is up to date.`);
} else {
  writeFileSync(OUTPUT, output);
  const pods = document.components.filter(
    (c) => c.source === "cocoapods",
  ).length;
  console.log(
    `Wrote ${relative}: ${document.components.length} components (${pods} pods), ${Object.keys(document.texts).length} distinct licence texts, ${(output.length / 1024).toFixed(0)} KiB.`,
  );
}
