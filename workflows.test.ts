import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The CI workflows name modules, paths and commands by hand, and nothing fails
// when one of those lists falls behind the tree: the workflow stays green while
// it checks less than its comments say. These tests pin each list to what it
// stands for, so the drift fails here instead.

const root = __dirname;

const readWorkflow = (name: string) =>
  readFileSync(join(root, ".github/workflows", name), "utf8");

/**
 * The text without YAML and shell comments: a name that is only mentioned
 * does not count.
 */
const withoutComments = (text: string) => text.replace(/(^|\s)#.*$/gm, "$1");

/**
 * The items of the YAML list under `key:`, up to the first line that is not
 * one.
 */
const listUnder = (text: string, key: string) => {
  const lines = withoutComments(text).split("\n");
  const start = lines.findIndex((line) => line.trim() === `${key}:`);
  const items: string[] = [];
  for (const line of start < 0 ? [] : lines.slice(start + 1)) {
    if (!line.trim()) continue;
    const item = line.match(/^\s*- (["']?)(.+)\1\s*$/);
    if (!item) break;
    items.push(item[2]);
  }
  return items;
};

describe("native-tests.yml", () => {
  // Gradle runs the tasks the command names and no others, so a module left
  // out passes CI whatever a pull request breaks in it. The first version ran
  // mpv-player alone while exoplayer-player and background-downloader had
  // suites of their own, ForegroundPromotionTest among them.
  const tasks = [
    ...withoutComments(readWorkflow("native-tests.yml")).matchAll(
      /:([\w-]+):testDebugUnitTest\b/g,
    ),
  ].map((match) => match[1]);
  const modulesWithJvmTests = readdirSync(join(root, "modules"), {
    withFileTypes: true,
  })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        existsSync(join(root, "modules", entry.name, "android/src/test")),
    )
    .map((entry) => entry.name);

  test("runs the JVM tests of every module that has some", () => {
    expect(modulesWithJvmTests).not.toEqual([]);
    // A non-empty list here names the modules to add to the Gradle command,
    // as :<module>:testDebugUnitTest.
    expect(modulesWithJvmTests.filter((name) => !tasks.includes(name))).toEqual(
      [],
    );
  });

  // The standalone Swift checks (scripts/ios/test-*.sh) need swiftc, so only
  // a macOS runner can run them; the runner script picks up every check, a new
  // one included.
  test("runs every standalone Swift check on macOS", () => {
    const workflow = withoutComments(readWorkflow("native-tests.yml"));
    expect(workflow).toMatch(/runs-on: macos-/);
    expect(workflow).toContain("bash scripts/ios/run-native-checks.sh");
  });

  // The JUnit and Swift readers replay the receiver vectors, and the Swift
  // checks live outside modules/: a change to any of them must start the job.
  test("starts on a change to what the native checks read", () => {
    const rules = listUnder(readWorkflow("native-tests.yml"), "modules");
    expect(rules).toEqual(
      expect.arrayContaining([
        "modules/**",
        "tests/native/**",
        "scripts/ios/**",
        "e2e/fixtures/receiver-protocol/**",
      ]),
    );
  });
});

describe.each([
  "native-tests.yml",
  "eas-update.yml",
  "eas-build.yml",
  "eas-status.yml",
  "walk.yml",
  "walk-ask.yml",
  "flow-tests.yml",
])("%s checkouts", (name) => {
  // Every job installs and builds the pull request's own code after its
  // checkout, which would otherwise leave a usable token in .git/config.
  const checkouts = withoutComments(readWorkflow(name))
    .split(/\n(?=[ \t]*- (?:name|uses): )/)
    .filter((step) => /uses: actions\/checkout@/.test(step));

  test("none keeps the token after the checkout", () => {
    expect(checkouts).not.toEqual([]);
    expect(
      checkouts.filter((step) => !/persist-credentials: false\b/.test(step)),
    ).toEqual([]);
  });
});

describe("eas-update.yml", () => {
  // The iPhone publish pins a runtime in app.json, and the Android fingerprint
  // hashes that file: publishing both once refused a commit the Android build
  // could take.
  test("restores app.json before it fingerprints the commit for Android", () => {
    const steps = withoutComments(readWorkflow("eas-update.yml")).split(
      /\n(?=[ \t]*- (?:name|uses): )/,
    );
    const pins = steps.findIndex((step) => step.includes("mv app.json.tmp"));
    const checks = steps.findIndex((step) =>
      step.includes("fingerprint:generate --platform android"),
    );
    expect(pins).toBeGreaterThan(-1);
    expect(checks).toBeGreaterThan(pins);
    expect(steps[checks]).toMatch(
      /git checkout -- app\.json[\s\S]*fingerprint:generate --platform android/,
    );
  });
});

describe("eas-build.yml", () => {
  // eas-cli prints the Apple team, a person's name and id, and the log is public.
  test("starts builds only through the script that hides the account", () => {
    const steps = withoutComments(readWorkflow("eas-build.yml"));
    expect(steps).not.toContain("eas-cli");
    expect(steps.match(/scripts\/eas\/queue-build\.sh/g)).toHaveLength(3);
  });

  const queue = (exit: number) => {
    const bin = mkdtempSync(join(tmpdir(), "eas-"));
    writeFileSync(
      join(bin, "bunx"),
      `#!/bin/sh
echo '[{"id":"b-1"}]'
cat >&2 <<'LOG'
Project Credentials Configuration
Apple Team                AB12CD34EF (JANE DOE (Individual))
All credentials are ready to build
Team JANE DOE (AB12CD34EF) signed in
Provisioning profile for AB12CD34EF is missing
See logs: https://expo.dev/accounts/a/projects/b/builds/0a-1
LOG
exit ${exit}
`,
      { mode: 0o755 },
    );
    const { stdout, stderr, status } = spawnSync(
      join(root, "scripts/eas/queue-build.sh"),
      ["iPhone"],
      {
        encoding: "utf8",
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      },
    );
    return { said: stdout + stderr, status };
  };

  test("a queued build says its id and link, and nothing of the account", () => {
    const { said, status } = queue(0);
    expect(status).toBe(0);
    expect(said).toContain("iPhone build: b-1");
    expect(said).toContain(
      "https://expo.dev/accounts/a/projects/b/builds/0a-1",
    );
    expect(said).not.toMatch(/JANE|AB12CD34EF/);
  });

  test("a failed one keeps the reason readable without the account", () => {
    const { said, status } = queue(1);
    expect(status).toBe(1);
    expect(said).toContain("Provisioning profile for [id hidden] is missing");
    expect(said).not.toMatch(/JANE|AB12CD34EF/);
  });
});

describe("linting.yml", () => {
  // CONTRIBUTING.md asks for `bun run test` before a pull request, and CI runs
  // the same commands as one job each. Both lists are kept by hand: CI gained
  // the bench's own tests and the local gate did not.
  const ciCommands = listUnder(readWorkflow("linting.yml"), "command");
  const localGate: string[] = JSON.parse(
    readFileSync(join(root, "package.json"), "utf8"),
  )
    .scripts.test.split("&&")
    .map((command: string) => command.trim().replace(/^bun run /, ""));
  // Biome without its fixes; the local gate runs the same rules through `lint`.
  const CI_ONLY = ["check"];

  test("bun run test runs every command of the CI gate", () => {
    expect(ciCommands).toContain("test:unit");
    // A non-empty list here names the scripts to chain into `test` in
    // package.json.
    expect(
      ciCommands.filter(
        (command) => !CI_ONLY.includes(command) && !localGate.includes(command),
      ),
    ).toEqual([]);
  });
});
