/**
 * Writes `features/about/licenses.generated.json` (see `licenses.ts`), or with
 * `--check` fails when it is stale. After `pod install` it adds CocoaPods'
 * acknowledgements too; `--check` ignores the pods, which exist only on a Mac.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { buildLicenseDocument, serialize } from "./licenses";

const ROOT = path.join(import.meta.dir, "..");
const OUTPUT = path.join(ROOT, "features/about/licenses.generated.json");
const SUPPORT_FILES = path.join(ROOT, "ios/Pods/Target Support Files");

// Every target's acknowledgements, merged: the extension's pods ship too.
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
      `${relative} is out of date: run \`bun scripts/generate-licenses.ts\` and commit it.`,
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
