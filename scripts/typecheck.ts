import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import process from "node:process";

const require = createRequire(import.meta.url);

const colors = {
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
  gray: "\x1b[90m",
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  underline: "\x1b[4m",
  bg: {
    red: "\x1b[41m",
    green: "\x1b[42m",
    yellow: "\x1b[43m",
    blue: "\x1b[44m",
  },
};

const border = "━".repeat(80);

const title = "🔥 ADAFIN TYPESCRIPT CHECK";
const titlePadding = Math.floor((80 - title.length) / 2);
const centeredTitle = " ".repeat(titlePadding) + title;

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;

function log(message: string, color = "") {
  if (useColor && color) {
    console.log(`${color}${message}${colors.reset}`);
  } else {
    console.log(String(message));
  }
}

function formatError(errorLine: string): string {
  if (!useColor) return errorLine;

  let formatted = errorLine.replace(
    /^([^(]+\([^)]+\):)/,
    `${colors.cyan}$1${colors.reset}`,
  );

  formatted = formatted.replace(
    /(error TS\d+:)/g,
    `${colors.red}${colors.bold}$1${colors.reset}`,
  );

  formatted = formatted.replace(
    /(Type '[^']*')/g,
    `${colors.yellow}$1${colors.reset}`,
  );

  formatted = formatted.replace(
    /(Property '[^']*')/g,
    `${colors.magenta}$1${colors.reset}`,
  );

  return formatted;
}

function parseErrorsAndCreateSummary(errorOutput: string): {
  formattedErrors: string[];
  errorsByFile: Map<string, number>;
} {
  const lines = errorOutput.split("\n").filter((line) => line.trim());
  const errorsByFile = new Map<string, number>();
  const formattedErrors: string[] = [];

  let currentError: string[] = [];

  for (const line of lines) {
    const trimmedLine = line.trim();
    if (!trimmedLine) continue;

    const errorMatch = line.match(/^([^(]+\([^)]+\):)\s*(error TS\d+:)/);

    if (errorMatch) {
      if (currentError.length > 0) {
        formattedErrors.push(currentError.join("\n"));
        currentError = [];
      }

      const filePath = errorMatch[1].split("(")[0];
      if (!errorsByFile.has(filePath)) {
        errorsByFile.set(filePath, 0);
      }
      errorsByFile.set(filePath, (errorsByFile.get(filePath) ?? 0) + 1);

      currentError.push(formatError(line));
    } else if (currentError.length > 0) {
      currentError.push(`  ${colors.gray}${line}${colors.reset}`);
    } else if (line.match(/Found \d+ errors? in \d+ files?/)) {
      // The summary line is skipped.
    } else {
      formattedErrors.push(formatError(line));
    }
  }

  if (currentError.length > 0) {
    formattedErrors.push(currentError.join("\n"));
  }

  return { formattedErrors, errorsByFile };
}

function createErrorSummaryTable(errorsByFile: Map<string, number>): string {
  if (errorsByFile.size === 0) return "";

  const sortedFiles = Array.from(errorsByFile.entries()).sort(
    (a, b) => b[1] - a[1],
  ); // Sort by error count descending

  let table = `\n${colors.gray}${colors.bold}Errors  Files${colors.reset}\n`;

  for (const [file, count] of sortedFiles) {
    const paddedCount = String(count).padStart(6);
    table += `${colors.red}${paddedCount}${colors.reset}  ${colors.cyan}${file}${colors.reset}\n`;
  }

  return table;
}

function runTypeCheck(): { ok: boolean } {
  const extraArgs = process.argv.slice(2);

  // --pretty false: TS 6 is pretty even when piped, which breaks the parser below.
  const runnerArgs = [
    "-p",
    "tsconfig.json",
    "--noEmit",
    "--pretty",
    "false",
    ...extraArgs,
  ];
  let execArgs: { cmd: string; args: string[] };
  try {
    const tscBin = require.resolve("typescript/bin/tsc");
    execArgs = { cmd: process.execPath, args: [tscBin, ...runnerArgs] };
  } catch {
    execArgs = { cmd: "tsc", args: runnerArgs };
  }

  try {
    log(
      `🔍 ${colors.bold}Running TypeScript type check...${colors.reset} ${colors.gray}${extraArgs.join(" ")}${colors.reset}`.trim(),
      colors.blue,
    );

    const MAX_BUFFER_SIZE = 64 * 1024 * 1024; // 64MB

    execFileSync(execArgs.cmd, execArgs.args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: MAX_BUFFER_SIZE,
      env: { ...process.env, FORCE_COLOR: "0" },
    });

    log(
      `✅ ${colors.bold}TypeScript check passed${colors.reset} - no errors found!`,
      colors.green,
    );
    return { ok: true };
  } catch (error) {
    const execError = error as { stderr?: string; stdout?: string };
    const errorOutput = [execError.stdout, execError.stderr]
      .filter((chunk): chunk is string => Boolean(chunk))
      .join("\n");

    // No output means tsc never ran; that must not pass CI.
    if (!errorOutput) {
      const message = error instanceof Error ? error.message : String(error);
      log(
        `❌ ${colors.bold}TypeScript check failed to start${colors.reset} ${colors.gray}${message}${colors.reset}`,
        colors.red,
      );
      return { ok: false };
    }

    const filteredLines = errorOutput.split("\n").filter((line) => line.trim());

    if (filteredLines.length > 0) {
      const remainingMatches = (
        filteredLines.join("\n").match(/\berror\s+TS\d+:/gi) || []
      ).length;

      const { formattedErrors, errorsByFile } = parseErrorsAndCreateSummary(
        filteredLines.join("\n"),
      );

      log(
        `\n${colors.bg.red} ERROR ${colors.reset} ${colors.red}${colors.bold}TypeScript errors found:${colors.reset}`,
      );
      console.log();

      for (let i = 0; i < formattedErrors.length; i++) {
        console.log(formattedErrors[i]);

        if (i < formattedErrors.length - 1) {
          console.log(); // Empty line between errors
        }
      }

      const summaryTable = createErrorSummaryTable(errorsByFile);
      if (summaryTable) {
        console.log(summaryTable);
      }

      const errorIcon = "🚨";
      log(
        `${errorIcon} ${colors.red}${colors.bold}${remainingMatches} TypeScript error${remainingMatches !== 1 ? "s" : ""}${colors.reset}`,
        "",
      );

      return { ok: false };
    }

    log(
      `✅ ${colors.bold}TypeScript check passed${colors.reset}`,
      colors.green,
    );
    return { ok: true };
  }
}

console.log(`${colors.blue}${colors.bold}${border}${colors.reset}`);
console.log(`${colors.blue}${colors.bold}${centeredTitle}${colors.reset}`);
console.log(`${colors.blue}${colors.bold}${border}${colors.reset}`);
console.log();

const result = runTypeCheck();

console.log();
if (!result.ok) {
  log(
    `${colors.red}${colors.bold}🔥 Typecheck failed - please fix the errors above${colors.reset}`,
  );
  process.exitCode = 1;
} else {
  log(
    `${colors.green}${colors.bold}🎉 All checks passed! Ready to ship 🚀${colors.reset}`,
  );
}
