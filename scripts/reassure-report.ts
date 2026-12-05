/**
 * Turns `.reassure/output.json` into the PR comment. Reassure's own thresholds
 * (5%, no absolute floor) are noise on shared CI and not configurable, so a 🔴
 * here means a regression past both floors below, or a render count that rose.
 */
import { readFileSync, writeFileSync } from "node:fs";

// Below either floor a change is timer noise or run-to-run variance.
const MIN_DURATION_DIFF_MS = 1;
const MIN_RELATIVE_DURATION_DIFF = 0.1;

interface Run {
  meanDuration: number;
  meanCount: number;
  issues?: { initialUpdateCount?: number; redundantUpdates?: number[] };
}

interface Entry {
  name: string;
  baseline?: Run;
  current?: Run;
  durationDiff: number;
  relativeDurationDiff: number;
  isDurationDiffSignificant: boolean;
  countDiff: number;
}

export interface ReassureOutput {
  metadata?: {
    current?: { branch?: string; commitHash?: string };
    baseline?: { branch?: string; commitHash?: string };
  };
  significant: Entry[];
  meaningless: Entry[];
  countChanged: Entry[];
  added: Entry[];
  removed: Entry[];
}

const isRealDurationChange = (entry: Entry) =>
  entry.isDurationDiffSignificant &&
  Math.abs(entry.durationDiff) >= MIN_DURATION_DIFF_MS &&
  Math.abs(entry.relativeDurationDiff) >= MIN_RELATIVE_DURATION_DIFF;

const fixed = (value: number) => value.toFixed(1);
const signed = (value: string, raw: number) => `${raw > 0 ? "+" : ""}${value}`;
const percent = (ratio: number) => signed(`${Math.round(ratio * 100)}%`, ratio);
const cell = (name: string) => name.replaceAll("|", "\\|");

const byRelativeChange = (a: Entry, b: Entry) =>
  Math.abs(b.relativeDurationDiff) - Math.abs(a.relativeDurationDiff);
const byCountChange = (a: Entry, b: Entry) =>
  Math.abs(b.countDiff) - Math.abs(a.countDiff);

const DURATION_HEADER = [
  "| Scenario | Before (ms) | After (ms) | Δ (ms) | Δ % |",
  "| --- | ---: | ---: | ---: | ---: |",
];
const COUNT_HEADER = [
  "| Scenario | Before | After | Δ |",
  "| --- | ---: | ---: | ---: |",
];
const SINGLE_HEADER = ["| Scenario | Duration (ms) |", "| --- | ---: |"];

const durationRow = (entry: Entry) =>
  `| ${cell(entry.name)} | ${fixed(entry.baseline?.meanDuration ?? 0)} | ${fixed(
    entry.current?.meanDuration ?? 0,
  )} | ${signed(fixed(entry.durationDiff), entry.durationDiff)} | ${percent(
    entry.relativeDurationDiff,
  )} |`;

const countRow = (entry: Entry) =>
  `| ${cell(entry.name)} | ${entry.baseline?.meanCount} | ${
    entry.current?.meanCount
  } | ${signed(String(entry.countDiff), entry.countDiff)} |`;

const section = (title: string, header: string[], rows: string[]) =>
  rows.length ? [`#### ${title}`, "", ...header, ...rows, ""] : [];

const sha = (run?: { commitHash?: string }) =>
  `\`${run?.commitHash?.slice(0, 7) ?? "unknown"}\``;

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

export const buildReport = (output: ReassureOutput): string => {
  const real = output.significant.filter(isRealDurationChange);
  const regressions = real
    .filter((entry) => entry.durationDiff > 0)
    .sort(byRelativeChange);
  const improvements = real
    .filter((entry) => entry.durationDiff < 0)
    .sort(byRelativeChange);
  const countUp = output.countChanged
    .filter((entry) => entry.countDiff > 0)
    .sort(byCountChange);
  const countDown = output.countChanged
    .filter((entry) => entry.countDiff < 0)
    .sort(byCountChange);
  const noise =
    output.significant.length - real.length + output.meaningless.length;

  const findings = regressions.length + countUp.length;
  const verdict = findings
    ? `🔴 ${plural(findings, "regression")}`
    : "✅ No regressions";
  const credits = improvements.length + countDown.length;

  return [
    `### 🐢 Performance: ${verdict}`,
    "",
    `${sha(output.metadata?.baseline)} → ${sha(output.metadata?.current)}`,
    "",
    ...section(
      "Duration regressions",
      DURATION_HEADER,
      regressions.map(durationRow),
    ),
    ...section("More renders", COUNT_HEADER, countUp.map(countRow)),
    ...section(
      "Added scenarios",
      SINGLE_HEADER,
      output.added.map(
        (entry) =>
          `| ${cell(entry.name)} | ${fixed(entry.current?.meanDuration ?? 0)} |`,
      ),
    ),
    ...section(
      "Removed scenarios",
      SINGLE_HEADER,
      output.removed.map(
        (entry) =>
          `| ${cell(entry.name)} | ${fixed(entry.baseline?.meanDuration ?? 0)} |`,
      ),
    ),
    ...(credits
      ? [
          `<details><summary>${plural(credits, "improvement")}</summary>`,
          "",
          ...section(
            "Duration improvements",
            DURATION_HEADER,
            improvements.map(durationRow),
          ),
          ...section("Fewer renders", COUNT_HEADER, countDown.map(countRow)),
          "</details>",
          "",
        ]
      : []),
    `${plural(noise, "scenario")} moved less than ${MIN_DURATION_DIFF_MS} ms or ${
      MIN_RELATIVE_DURATION_DIFF * 100
    }% (noise).`,
    "",
  ].join("\n");
};

if (require.main === module) {
  const [input = ".reassure/output.json", output = ".reassure/comment.md"] =
    process.argv.slice(2);
  writeFileSync(
    output,
    buildReport(JSON.parse(readFileSync(input, "utf8")) as ReassureOutput),
  );
}
