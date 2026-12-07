/**
 * Writes `features/about/licenses.generated.json` (see `licenses.ts`), or with
 * `--check` fails when it is stale. After `pod install` it adds CocoaPods'
 * acknowledgements too; `--check` ignores the pods, which exist only on a Mac.
 * `--require-pods` fails when there are none, for the store build's own step.
 */
import path from "node:path";
import { generateLicenses } from "./licenses";

const { ok, message } = generateLicenses({
  rootDir: path.join(import.meta.dir, ".."),
  check: process.argv.includes("--check"),
  requirePods: process.argv.includes("--require-pods"),
});

if (ok) {
  console.log(message);
} else {
  console.error(message);
  process.exit(1);
}
