/**
 * bun applies a patch only when its `name@version` key matches the version in
 * bun.lock, and silently skips it otherwise (or with no version). This fails CI
 * on either.
 */
import { readFileSync } from "node:fs";

const packageJson = JSON.parse(readFileSync("package.json", "utf8")) as {
  patchedDependencies?: Record<string, string>;
};

// Declared here: the tsconfig loads node types, not bun's.
declare const Bun: { JSONC: { parse: (text: string) => unknown } };

const parseLockfile = (): { packages?: Record<string, unknown> } => {
  // bun.lock is JSONC. A guard that cannot read it must not pass.
  try {
    return Bun.JSONC.parse(readFileSync("bun.lock", "utf8")) as {
      packages?: Record<string, unknown>;
    };
  } catch (error) {
    console.error(
      "🚨 Failed to parse bun.lock - has its format changed?",
      error,
    );
    process.exit(1);
  }
};

// From the resolution tuples, not a text search: bun.lock also echoes the
// patchedDependencies block, which would match a stale key against itself.
const resolvedVersions = new Map<string, Set<string>>();
for (const entry of Object.values(parseLockfile().packages ?? {})) {
  const resolution = Array.isArray(entry) ? entry[0] : undefined;
  if (typeof resolution !== "string") continue;
  // The last "@", for scoped names.
  const separatorIndex = resolution.lastIndexOf("@");
  if (separatorIndex <= 0) continue;
  const name = resolution.slice(0, separatorIndex);
  const version = resolution.slice(separatorIndex + 1);
  const versions = resolvedVersions.get(name) ?? new Set<string>();
  versions.add(version);
  resolvedVersions.set(name, versions);
}

const patchedDependencies = packageJson.patchedDependencies ?? {};
const errors: string[] = [];

for (const key of Object.keys(patchedDependencies)) {
  const separatorIndex = key.lastIndexOf("@");
  if (separatorIndex <= 0) {
    errors.push(
      `"${key}": version-less patchedDependencies keys are silently ignored by bun, use "name@version".`,
    );
    continue;
  }
  const name = key.slice(0, separatorIndex);
  const version = key.slice(separatorIndex + 1);

  const versions = [...(resolvedVersions.get(name) ?? [])];
  if (!versions.includes(version)) {
    errors.push(
      `"${key}": bun.lock resolves ${name} to ${versions.join(", ") || "<not found>"}, ` +
        `so the patch will be silently skipped. Re-generate it: ` +
        `\`bun patch ${name}\`, re-apply ${patchedDependencies[key]}, then \`bun patch --commit 'node_modules/${name}'\`, ` +
        `and update the patchedDependencies key.`,
    );
  }
}

if (errors.length > 0) {
  console.error("🚨 patchedDependencies drift detected:\n");
  for (const error of errors) {
    console.error(`  - ${error}`);
  }
  process.exit(1);
}

console.log(
  `✅ patchedDependencies keys match resolved versions (${Object.keys(patchedDependencies).length} patch(es) checked)`,
);
