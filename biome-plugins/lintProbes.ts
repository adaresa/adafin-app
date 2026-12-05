import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");

type LintProbe = {
  /** Decides which biome.json overrides apply. */
  dir: string;
  /** Output is matched on it, so names must differ. */
  name: string;
  content: string;
};

const escapeRegExp = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Lints the probes and `existing` in one Biome run and returns the plugin-flagged
 * lines by file name. Probes are written under their `dir` so the overrides that
 * wire the plugins apply: a lint of stdin runs no plugin.
 */
export const pluginLines = (
  probes: LintProbe[],
  existing: string[] = [],
): Record<string, number[]> => {
  const folders: string[] = [];
  try {
    const files = probes.map((probe) => {
      const folder = fs.mkdtempSync(path.join(ROOT, probe.dir, ".lint-probe-"));
      folders.push(folder);
      const file = path.join(folder, probe.name);
      fs.writeFileSync(file, probe.content);
      return file;
    });
    const targets = [
      ...files,
      ...existing.map((file) => path.join(ROOT, file)),
    ];
    const result = spawnSync(
      "bunx",
      ["biome", "lint", "--colors=off", "--max-diagnostics=500", ...targets],
      { cwd: ROOT, encoding: "utf8" },
    );
    const output = `${result.stdout}${result.stderr}`;
    // A Biome that never ran reports nothing, which would pass.
    if (result.error || !output.includes(`Checked ${targets.length} file`)) {
      throw new Error(
        `biome lint did not check the probes: ${result.error ?? output}`,
      );
    }
    const names = [
      ...probes.map((probe) => probe.name),
      ...existing.map((file) => path.basename(file)),
    ];
    return Object.fromEntries(
      names.map((name) => [
        name,
        [
          ...output.matchAll(
            new RegExp(`[\\\\/]${escapeRegExp(name)}:(\\d+):\\d+ plugin`, "g"),
          ),
        ]
          .map((match) => Number(match[1]))
          .sort((a, b) => a - b),
      ]),
    );
  } finally {
    for (const folder of folders) {
      fs.rmSync(folder, { recursive: true, force: true });
    }
  }
};

type PluginEntry = { path: string; includes: string[] };

// The override that loads a plugin, for folders a probe cannot go in.
export const pluginScope = (plugin: string) => {
  const config = JSON.parse(
    fs.readFileSync(path.join(ROOT, "biome.json"), "utf8"),
  );
  for (const override of config.overrides) {
    const entry = override.plugins?.find(
      (item: PluginEntry) => item.path === plugin,
    );
    if (entry) return { files: override.includes as string[], entry };
  }
  throw new Error(`no biome.json override loads ${plugin}`);
};
