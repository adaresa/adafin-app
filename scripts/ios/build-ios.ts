#!/usr/bin/env -S bun --transpile-only
/**
 * Builds and runs the iOS app like `expo run:ios`, or builds a production IPA
 * like `eas build -p ios --local` without an EAS login. Options: `--help`.
 *
 *   EXPO_TV=0 bun scripts/ios/build-ios.ts [options]
 */

/* eslint-disable @typescript-eslint/no-var-requires */
const fs = require("node:fs");
const path = require("node:path");
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { spawn, execSync, spawnSync } = require("node:child_process");

import type { ChildProcess } from "node:child_process";

let metroProcess: ChildProcess | null = null;

const DEFAULT_METRO_PORT = 8081;

// Avoids the privileged ports.
const MIN_PORT = 1024;

const MAX_PORT = 65535;

const PROGRESS_LINE_WIDTH = 60;

const MAX_BUILD_BUFFER = 100 * 1024 * 1024;

/** Lines of captured xcodebuild stdout replayed when a non-verbose build fails */
const FAILURE_LOG_TAIL_LINES = 200;

const DEFAULT_BUILD_TIMEOUT_MS = 30 * 60 * 1000;

const DERIVED_DATA_APP_PATH_REGEX =
  /\/[\S]+\/DerivedData\/[\S]+\/Build\/Products\/[\S]+-[\S]+\/[\S]+\.app/;

const IOS_DIR_NAME = "ios";

const MAX_BUILD_TIMEOUT_MS = 2 * 60 * 60 * 1000;

const SIMULATOR_BOOT_WAIT_MS = 30 * 1000;

/** Lines of output shown when no error line is found */
const ERROR_OUTPUT_TAIL_LINES = 50;

/**
 * Validates a path against shell injection and returns it absolute. With
 * `projectRoot`, the path must stay inside it (or the system temp directory).
 */
function sanitizePath(
  inputPath: string,
  projectRoot?: string,
  mustExist = false,
): string {
  if (typeof inputPath !== "string" || inputPath.trim() === "") {
    throw new Error("Path must be a non-empty string");
  }

  if (inputPath.includes("\0")) {
    throw new Error("Path contains null byte");
  }

  const resolved = path.resolve(inputPath);

  // Shell metacharacters; a tilde is allowed for Unix home paths.
  const dangerousChars = /[`$&|;<>(){}[\]!#]/;
  if (dangerousChars.test(resolved)) {
    throw new Error(
      `Path contains potentially dangerous characters: ${resolved}`,
    );
  }

  if (projectRoot) {
    const absProjectRoot = path.resolve(projectRoot);
    const systemTempDir = require("node:os").tmpdir();
    if (
      !resolved.startsWith(absProjectRoot) &&
      !resolved.startsWith(systemTempDir)
    ) {
      throw new Error(
        `Path escapes project boundary: ${resolved} (expected within ${absProjectRoot})`,
      );
    }
  }

  if (mustExist && !fs.existsSync(resolved)) {
    throw new Error(`Path does not exist: ${resolved}`);
  }

  if (mustExist && fs.existsSync(resolved)) {
    try {
      const realPath = fs.realpathSync(resolved);
      if (projectRoot) {
        const absProjectRoot = path.resolve(projectRoot);
        const systemTempDir = require("node:os").tmpdir();
        if (
          !realPath.startsWith(absProjectRoot) &&
          !realPath.startsWith(systemTempDir)
        ) {
          throw new Error(
            `Symlink resolves outside project boundary: ${realPath}`,
          );
        }
      }
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        error.message?.includes("project boundary")
      ) {
        throw error;
      }
      // Other errors (permissions, say) are ignored.
    }
  }

  return resolved;
}

function validateBundleId(bundleId: string): string {
  if (!/^[a-zA-Z0-9.-]+$/.test(bundleId)) {
    throw new Error(`Invalid bundle ID format: ${bundleId}`);
  }
  return bundleId;
}

function validateSchemeName(scheme: string): string {
  if (!/^[a-zA-Z0-9 _-]+$/.test(scheme)) {
    throw new Error(`Invalid scheme name format: ${scheme}`);
  }
  return scheme;
}

function validatePort(port: number): number {
  if (!Number.isInteger(port)) {
    throw new Error(`Port must be an integer, got: ${port}`);
  }
  if (port < MIN_PORT || port > MAX_PORT) {
    throw new Error(
      `Port must be between ${MIN_PORT} and ${MAX_PORT} (got ${port}). Privileged ports (below ${MIN_PORT}) are not allowed.`,
    );
  }
  return port;
}

function validateTimeout(timeoutMs: number): number {
  if (!Number.isInteger(timeoutMs)) {
    throw new Error(`Timeout must be an integer, got: ${timeoutMs}`);
  }
  if (timeoutMs < 0) {
    throw new Error(
      `Timeout cannot be negative, got ${timeoutMs}ms. Use --no-timeout to disable timeout.`,
    );
  }
  if (timeoutMs > MAX_BUILD_TIMEOUT_MS) {
    console.warn(
      `\x1b[33m⚠ Warning: Custom timeout ${timeoutMs / 1000}s exceeds default limit of ${MAX_BUILD_TIMEOUT_MS / 1000}s. Proceeding anyway.\x1b[0m`,
    );
  }
  return timeoutMs;
}

interface BuildOptions {
  configuration: "Debug" | "Release";
  device?: string;
  scheme?: string;
  bundler: boolean;
  install: boolean;
  clean: boolean;
  projectRoot: string;
  port: number;
  production: boolean;
  output?: string;
  simulator: boolean;
  skipCredentials: boolean;
  verbose: boolean;
  buildTimeout: number;
  noTimeout: boolean;
}

interface XcodeProject {
  name: string;
  isWorkspace: boolean;
  path: string;
}

interface Device {
  udid: string;
  name: string;
  state: string;
  isSimulator: boolean;
}

function parseArgs(argv: string[]): BuildOptions {
  const args = argv.slice(2);
  const options: BuildOptions = {
    configuration: "Debug",
    bundler: true,
    install: true,
    clean: false,
    projectRoot: process.cwd(),
    port: DEFAULT_METRO_PORT,
    production: false,
    simulator: false,
    skipCredentials: false,
    verbose: false,
    buildTimeout: DEFAULT_BUILD_TIMEOUT_MS,
    noTimeout: false,
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    switch (arg) {
      case "--help":
      case "-h":
        printHelp();
        process.exit(0);
        break;
      case "--configuration": {
        const configArg = args[++i];
        if (!configArg) {
          throw new Error("--configuration requires an argument");
        }
        options.configuration = configArg as "Debug" | "Release";
        break;
      }
      case "--device":
      case "-d": {
        const deviceArg = args[++i];
        if (!deviceArg) {
          throw new Error("--device requires an argument");
        }
        options.device = deviceArg;
        break;
      }
      case "--scheme": {
        const schemeArg = args[++i];
        if (!schemeArg) {
          throw new Error("--scheme requires an argument");
        }
        options.scheme = schemeArg;
        break;
      }
      case "--no-bundler":
        options.bundler = false;
        break;
      case "--no-install":
        options.install = false;
        break;
      case "--clean":
        options.clean = true;
        break;
      case "--project-root": {
        const rootPath = args[++i];
        if (!rootPath) {
          throw new Error("--project-root requires a path argument");
        }
        const resolved = path.resolve(rootPath);
        if (!fs.existsSync(resolved)) {
          throw new Error(`Project root does not exist: ${resolved}`);
        }
        if (!fs.statSync(resolved).isDirectory()) {
          throw new Error(`Project root is not a directory: ${resolved}`);
        }
        options.projectRoot = resolved;
        break;
      }
      case "--port":
      case "-p": {
        const portArg = args[++i];
        if (!portArg) {
          throw new Error("--port requires an argument");
        }
        const effectivePort = parseInt(portArg, 10);
        // A port that does not parse falls back to the default.
        const validPort = Number.isNaN(effectivePort)
          ? DEFAULT_METRO_PORT
          : effectivePort;
        options.port = validatePort(validPort);
        break;
      }
      case "--production":
        options.production = true;
        options.configuration = "Release";
        options.skipCredentials = true; // Default to unsigned builds
        break;
      case "--output":
      case "-o": {
        const outputArg = args[++i];
        if (!outputArg) {
          throw new Error("--output requires a path argument");
        }
        const resolvedOutput = path.resolve(outputArg);
        const outputDir = path.dirname(resolvedOutput);
        if (!fs.existsSync(outputDir)) {
          throw new Error(`Output directory does not exist: ${outputDir}`);
        }
        if (!fs.statSync(outputDir).isDirectory()) {
          throw new Error(`Output path is not a directory: ${outputDir}`);
        }
        options.output = resolvedOutput;
        break;
      }
      case "--simulator":
        options.simulator = true;
        break;
      case "--skip-credentials":
        options.skipCredentials = true;
        break;
      case "--sign":
        options.skipCredentials = false;
        break;
      case "--verbose":
        options.verbose = true;
        break;
      case "--no-timeout":
        options.noTimeout = true;
        break;
      case "--timeout": {
        const timeoutArg = args[++i];
        if (!timeoutArg) {
          throw new Error("--timeout requires an argument");
        }
        const timeoutSeconds = parseInt(timeoutArg, 10);
        if (Number.isNaN(timeoutSeconds)) {
          throw new Error(
            "Invalid timeout value. Must be a number in seconds.",
          );
        }
        options.buildTimeout = validateTimeout(timeoutSeconds * 1000);
        break;
      }
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Standalone iOS Build Script

Usage:
  EXPO_TV=0 bun scripts/ios/build-ios.ts [options]

Development Build Options:
  --configuration [Debug|Release]  Xcode build configuration (default: Debug)
  --device, -d [name|udid]         Target device or simulator
  --scheme [name]                  Xcode scheme to build
  --no-bundler                     Skip starting Metro bundler
  --no-install                     Skip installing dependencies (pods)
  --clean                          Clean build before building
  --project-root [path]            Project root directory (default: cwd)
  --port, -p [number]              Metro bundler port (default: ${DEFAULT_METRO_PORT})

Production Build Options:
  --production                     Build unsigned production archive (default: no signing)
  --output, -o [path]              Output path for build artifact
  --simulator                      Build .app for simulator instead of device
  --sign                           Enable code signing (creates signed IPA)
  --timeout [seconds]              Build timeout in seconds (default: ${DEFAULT_BUILD_TIMEOUT_MS / 1000}s = 30min)
  --no-timeout                     Disable build timeout entirely

Output Options:
  --verbose                        Stream full xcodebuild output to console.
                                   When disabled, the last ${FAILURE_LOG_TAIL_LINES} lines of
                                   xcodebuild output are replayed on failure.
  --help, -h                       Show this help message

Environment Variables:
  EXPO_TV=0|1                      Set to 0 for phone, 1 for TV builds
  NODE_ENV                         Set to 'production' for Release builds

Examples:
  # Development build
  EXPO_TV=0 bun scripts/ios/build-ios.ts
  EXPO_TV=0 bun scripts/ios/build-ios.ts --device "iPhone 15"

  # Production unsigned build (default)
  EXPO_TV=0 bun scripts/ios/build-ios.ts --production

  # Production signed IPA
  EXPO_TV=0 bun scripts/ios/build-ios.ts --production --sign

  # Production simulator build
  EXPO_TV=0 bun scripts/ios/build-ios.ts --production --simulator

  # Long build without timeout
  EXPO_TV=0 bun scripts/ios/build-ios.ts --production --no-timeout
`);
}

const log = {
  info: (msg: string) => console.log(`\x1b[36m›\x1b[0m ${msg}`),
  success: (msg: string) => console.log(`\x1b[32m✓\x1b[0m ${msg}`),
  warn: (msg: string) => console.log(`\x1b[33m⚠\x1b[0m ${msg}`),
  error: (msg: string) => console.error(`\x1b[31m✖\x1b[0m ${msg}`),
  step: (msg: string) => console.log(`\x1b[1m› ${msg}\x1b[0m`),
};

/** Prints stderr, then the error lines of stdout, else its last lines. */
function displayBuildError(
  stderr: string,
  stdout: string,
  errorPatterns: string[] = [
    "error:",
    "Error:",
    "fatal error",
    "** BUILD FAILED **",
    "** ARCHIVE FAILED **",
    "** EXPORT FAILED **",
  ],
): void {
  if (stderr.trim()) {
    console.error("\n--- Build Error Output (stderr) ---");
    console.error(stderr);
    console.error("--- End stderr ---\n");
  }

  const errorLines = stdout
    .split("\n")
    .filter((line: string) =>
      errorPatterns.some((pattern) => line.includes(pattern)),
    );

  if (errorLines.length > 0) {
    console.error("\n--- Build Errors (from stdout) ---");
    for (const line of errorLines) {
      console.error(line);
    }
    console.error("--- End Build Errors ---\n");
  }

  // Linker failures carry no "error:" token, so the filter above drops the
  // symbol name and the "referenced from" lines that name the culprit.
  const stdoutLines = stdout.split("\n");
  const undefIdx = stdoutLines.findIndex((line: string) =>
    line.includes("Undefined symbols"),
  );
  if (undefIdx >= 0) {
    console.error("\n--- Linker error detail ---");
    console.error(stdoutLines.slice(undefIdx, undefIdx + 40).join("\n"));
    console.error("--- End linker error detail ---\n");
  } else if (errorLines.length === 0 && stdout.trim()) {
    const lastLines = stdoutLines.slice(-ERROR_OUTPUT_TAIL_LINES).join("\n");
    console.error(
      `\n--- Last ${ERROR_OUTPUT_TAIL_LINES} lines of build output ---`,
    );
    console.error(lastLines);
    console.error("--- End build output ---\n");
  }
}

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

function assertPlatform(): void {
  if (process.platform !== "darwin") {
    log.error("iOS apps can only be built on macOS devices.");
    log.info("Use `eas build -p ios` to build in the cloud.");
    process.exit(1);
  }
}

/** The project or workspace in ios/, the workspace when both exist. */
function findXcodeProject(projectRoot: string): XcodeProject {
  const iosPath = path.join(projectRoot, IOS_DIR_NAME);

  try {
    if (!fs.existsSync(iosPath)) {
      log.error(`iOS directory not found at: ${iosPath}`);
      log.info("Run `bunx expo prebuild` to generate the iOS project.");
      process.exit(1);
    }

    let files: string[];
    try {
      files = fs.readdirSync(iosPath);
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      log.error(`Failed to read iOS directory: ${errorMessage}`);
      log.info(`Check permissions for directory: ${iosPath}`);
      process.exit(1);
    }

    const workspace = files.find((f: string) => f.endsWith(".xcworkspace"));
    if (workspace) {
      return {
        name: workspace,
        isWorkspace: true,
        path: path.join(iosPath, workspace),
      };
    }

    const project = files.find((f: string) => f.endsWith(".xcodeproj"));
    if (project) {
      return {
        name: project,
        isWorkspace: false,
        path: path.join(iosPath, project),
      };
    }

    log.error("No Xcode project or workspace found in ios/ directory");
    log.info("Run `bunx expo prebuild` to generate the iOS project.");
    process.exit(1);
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    log.error(`Unexpected error finding Xcode project: ${errorMessage}`);
    throw error;
  }
}

function getSchemes(xcodeProject: XcodeProject): string[] {
  try {
    const flag = xcodeProject.isWorkspace ? "-workspace" : "-project";
    const safePath = sanitizePath(xcodeProject.path);
    const result = spawnSync("xcodebuild", ["-list", flag, safePath], {
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "pipe"],
    });
    const output = result.stdout || "";

    const schemesMatch = output.match(/Schemes:\s*\n([\s\S]*?)(?:\n\n|\n$|$)/);
    if (schemesMatch) {
      return schemesMatch[1]
        .split("\n")
        .map((s: string) => s.trim())
        .filter(Boolean);
    }
  } catch (error) {
    console.warn(
      `Warning: Failed to list Xcode schemes for project "${xcodeProject.path}". Falling back to project-name-based scheme inference.`,
      error,
    );
  }

  const name = xcodeProject.name.replace(/\.(xcworkspace|xcodeproj)$/, "");
  return [name];
}

function resolveScheme(
  xcodeProject: XcodeProject,
  schemeName?: string,
): string {
  const schemes = getSchemes(xcodeProject);

  if (schemeName && schemes.includes(schemeName)) {
    return validateSchemeName(schemeName);
  }

  if (schemes.length === 0) {
    log.error("No schemes found in Xcode project");
    process.exit(1);
  }

  const projectName = xcodeProject.name.replace(
    /\.(xcworkspace|xcodeproj)$/,
    "",
  );
  const matchingScheme = schemes.find((s) => s === projectName);

  const finalScheme = matchingScheme || schemes[0];
  return validateSchemeName(finalScheme);
}

function getAvailableSimulators(): Device[] {
  try {
    const output = execSync("xcrun simctl list devices available --json", {
      encoding: "utf-8",
    });
    const devicesData = JSON.parse(output);
    const devices: Device[] = [];

    for (const [runtime, deviceList] of Object.entries(
      devicesData.devices || {},
    )) {
      if (!runtime.includes("iOS")) continue;

      for (const device of deviceList as any[]) {
        devices.push({
          udid: device.udid,
          name: device.name,
          state: device.state,
          isSimulator: true,
        });
      }
    }

    return devices;
  } catch {
    return [];
  }
}

function resolveDevice(deviceName?: string): Device {
  const simulators = getAvailableSimulators();

  if (simulators.length === 0) {
    log.error("No iOS simulators available.");
    log.info("Create a simulator using Xcode or `xcrun simctl create`");
    process.exit(1);
  }

  if (deviceName) {
    const match = simulators.find(
      (d) =>
        d.udid.toLowerCase() === deviceName.toLowerCase() ||
        d.name.toLowerCase().includes(deviceName.toLowerCase()),
    );
    if (match) {
      return match;
    }
    log.warn(`Device "${deviceName}" not found, using default simulator.`);
  }

  const bootedDevice = simulators.find((d) => d.state === "Booted");
  if (bootedDevice) {
    return bootedDevice;
  }

  const iPhoneDevice = simulators.find((d) => d.name.includes("iPhone"));
  return iPhoneDevice || simulators[0];
}

function installPods(projectRoot: string): void {
  const iosPath = path.join(projectRoot, IOS_DIR_NAME);
  const podfilePath = path.join(iosPath, "Podfile");

  if (!fs.existsSync(podfilePath)) {
    log.info("No Podfile found, skipping pod install");
    return;
  }

  log.step("Installing CocoaPods dependencies...");

  try {
    execSync("pod install", {
      cwd: iosPath,
      stdio: "inherit",
      env: { ...process.env },
    });
    log.success("Pods installed successfully");
  } catch (_error) {
    log.warn("Pod install failed, trying with repo update...");
    try {
      execSync("pod install --repo-update", {
        cwd: iosPath,
        stdio: "inherit",
        env: { ...process.env },
      });
      log.success("Pods installed successfully");
    } catch {
      log.error("Failed to install CocoaPods dependencies");
      process.exit(1);
    }
  }
}

function getXcodeBuildArgs(
  xcodeProject: XcodeProject,
  scheme: string,
  device: Device,
  options: BuildOptions,
): string[] {
  const args = [
    xcodeProject.isWorkspace ? "-workspace" : "-project",
    xcodeProject.path,
    "-configuration",
    options.configuration,
    "-scheme",
    scheme,
    "-destination",
    `id=${device.udid}`,
  ];

  if (options.clean) {
    args.push("clean", "build");
  }

  return args;
}

function getProcessEnv(options: BuildOptions): NodeJS.ProcessEnv {
  return {
    ...process.env,
    RCT_METRO_PORT: options.port.toString(),
    RCT_NO_LAUNCH_PACKAGER: options.bundler ? undefined : "true",
    EXPO_TV: process.env.EXPO_TV,
  };
}

async function runXcodeBuild(
  args: string[],
  env: NodeJS.ProcessEnv,
  verbose = false,
): Promise<string> {
  return new Promise((resolve, reject) => {
    log.step("Building iOS app...");
    log.info(`xcodebuild ${args.join(" ")}`);

    const buildProcess = spawn("xcodebuild", args, {
      env,
      stdio: ["inherit", "pipe", "pipe"],
    });

    let output = "";
    let errorOutput = "";

    // Always captured: the binary path is read from it.
    buildProcess.stdout?.on("data", (data: Buffer) => {
      const str = data.toString();
      output += str;

      if (verbose) {
        process.stdout.write(str);
      } else {
        if (str.includes("Build succeeded")) {
          log.success("Build succeeded");
        } else if (str.includes("Compiling")) {
          const match = str.match(/Compiling\s+(\S+)/);
          if (match) {
            process.stdout.write(
              `\r  Compiling ${match[1]}...`.padEnd(PROGRESS_LINE_WIDTH),
            );
          }
        }
      }
    });

    buildProcess.stderr?.on("data", (data: Buffer) => {
      const str = data.toString();
      errorOutput += str;
      if (verbose) {
        process.stderr.write(str);
      }
    });

    // Nothing was streamed in non-verbose mode, so replay the captured output
    // for CI. xcodebuild reports compile errors on stdout, not stderr.
    const dumpFailureLogs = () => {
      if (verbose) return;
      const tail = output
        .split("\n")
        .slice(-FAILURE_LOG_TAIL_LINES)
        .join("\n")
        .trim();
      if (tail) {
        log.info(`Last ${FAILURE_LOG_TAIL_LINES} lines of xcodebuild output:`);
        console.error(tail);
      }
      if (errorOutput) {
        console.error(errorOutput);
      }
    };

    buildProcess.on("close", (code: number | null) => {
      if (!verbose) {
        process.stdout.write("\n");
      }
      if (code === 0) {
        resolve(output);
      } else if (code === null) {
        log.error("xcodebuild process terminated abnormally (no exit code)");
        dumpFailureLogs();
        reject(new Error("Build process exited without code"));
      } else {
        log.error(`xcodebuild exited with code ${code}`);
        dumpFailureLogs();
        reject(new Error(`Build failed with code ${code}`));
      }
    });
  });
}

function extractBinaryPath(buildOutput: string): string | null {
  const buildDirMatch = buildOutput.match(
    /export CONFIGURATION_BUILD_DIR\\?=(.+)$/m,
  );
  const appNameMatch = buildOutput.match(
    /export UNLOCALIZED_RESOURCES_FOLDER_PATH\\?=(.+)$/m,
  );

  if (buildDirMatch && appNameMatch) {
    return path.join(buildDirMatch[1], appNameMatch[1]);
  }

  const appPathMatch = buildOutput.match(DERIVED_DATA_APP_PATH_REGEX);
  return appPathMatch ? appPathMatch[0] : null;
}

async function waitForSimulatorBoot(
  udid: string,
  maxWaitMs: number,
): Promise<void> {
  const startTime = Date.now();
  const pollIntervalMs = 1000; // Check every second

  while (Date.now() - startTime < maxWaitMs) {
    try {
      const result = execSync("xcrun simctl list devices --json", {
        encoding: "utf-8",
      });
      const data = JSON.parse(result);

      let isBooted = false;
      const devices = data.devices || {};

      for (const runtime in devices) {
        if (Object.hasOwn(devices, runtime)) {
          const deviceList = devices[runtime];
          if (Array.isArray(deviceList)) {
            const device = deviceList.find((d: any) => d.udid === udid);
            if (device && device.state === "Booted") {
              isBooted = true;
              break;
            }
          }
        }
      }

      if (isBooted) {
        log.info("Simulator is ready");
        return;
      }
    } catch {
      // Not booted yet; keep polling.
    }

    await sleep(pollIntervalMs);
  }

  throw new Error(
    `Simulator failed to boot within ${maxWaitMs / 1000} seconds`,
  );
}

async function launchApp(binaryPath: string, device: Device): Promise<void> {
  log.step("Installing and launching app...");

  const sanitizedBinaryPath = sanitizePath(binaryPath);

  if (device.state !== "Booted") {
    log.info(`Booting simulator: ${device.name}`);
    try {
      // An argument array, so the UDID cannot inject a command.
      spawnSync("xcrun", ["simctl", "boot", device.udid], { stdio: "ignore" });
    } catch {
      // May already be booting.
    }
  }

  spawnSync("open", ["-a", "Simulator"], { stdio: "ignore" });

  await waitForSimulatorBoot(device.udid, SIMULATOR_BOOT_WAIT_MS);

  log.info("Installing app on simulator...");
  try {
    const installResult = spawnSync(
      "xcrun",
      ["simctl", "install", device.udid, sanitizedBinaryPath],
      { stdio: "inherit" },
    );
    if (installResult.status !== 0) {
      throw new Error("simctl install failed");
    }
  } catch (error) {
    log.error("Failed to install app on simulator");
    throw error;
  }

  const infoPlistPath = path.join(sanitizedBinaryPath, "Info.plist");
  let bundleId: string | null = null;

  try {
    const bundleIdResult = spawnSync(
      "/usr/libexec/PlistBuddy",
      ["-c", "Print:CFBundleIdentifier", infoPlistPath],
      { encoding: "utf-8" },
    );
    if (bundleIdResult.status === 0 && bundleIdResult.stdout) {
      bundleId = validateBundleId(bundleIdResult.stdout.toString().trim());
    }
  } catch {
    log.warn("Could not read bundle ID from Info.plist");
  }

  if (bundleId) {
    log.info(`Launching app: ${bundleId}`);
    try {
      const launchResult = spawnSync(
        "xcrun",
        ["simctl", "launch", device.udid, bundleId],
        { stdio: "inherit" },
      );
      if (launchResult.status !== 0) {
        throw new Error("simctl launch failed");
      }
      log.success(`App launched on ${device.name}`);
    } catch (error) {
      log.error("Failed to launch app");
      throw error;
    }
  }
}

function startMetroBundler(projectRoot: string, port: number): void {
  log.step("Starting Metro bundler...");

  metroProcess = spawn("bunx", ["expo", "start", "--port", port.toString()], {
    cwd: sanitizePath(projectRoot),
    stdio: "inherit",
    detached: true,
    env: { ...process.env },
  });

  if (metroProcess) {
    metroProcess.unref();
  }
  log.info(`Metro bundler started on port ${port}`);
}

function cleanupMetroBundler(): void {
  if (metroProcess && !metroProcess.killed) {
    try {
      metroProcess.kill();
      log.info("Metro bundler stopped");
    } catch (_error) {
      // Already gone.
    }
  }
}

process.on("exit", cleanupMetroBundler);
const handleExit = (signal: NodeJS.Signals, exitCode: number) => () => {
  log.info(`Received ${signal}, shutting down gracefully...`);
  cleanupMetroBundler();
  process.exit(exitCode);
};

process.on("SIGINT", handleExit("SIGINT", 130));
process.on("SIGTERM", handleExit("SIGTERM", 143));

interface AppConfig {
  expo?: {
    ios?: {
      bundleIdentifier?: string;
    };
  };
  ios?: {
    bundleIdentifier?: string;
  };
}

function getAppConfig(projectRoot: string): AppConfig {
  const appJsonPath = path.join(projectRoot, "app.json");
  const appConfigPath = path.join(projectRoot, "app.config.js");
  const appConfigTsPath = path.join(projectRoot, "app.config.ts");

  if (fs.existsSync(appJsonPath)) {
    try {
      const content = fs.readFileSync(appJsonPath, "utf-8");
      const parsed = JSON.parse(content);
      return parsed.expo || parsed;
    } catch (error) {
      log.warn(
        `Failed to parse app.json: ${error instanceof Error ? error.message : "Unknown error"}`,
      );
      log.info("Continuing with default configuration");
      return {};
    }
  }

  // JS/TS configs are not evaluated; their apps get the defaults.
  if (fs.existsSync(appConfigPath) || fs.existsSync(appConfigTsPath)) {
    log.warn("Dynamic app config detected. Using defaults for bundle ID.");
    return {};
  }

  return {};
}

function getBundleIdentifier(
  projectRoot: string,
  xcodeProject: XcodeProject,
): string {
  const appConfig = getAppConfig(projectRoot);

  if (appConfig.ios?.bundleIdentifier) {
    return appConfig.ios.bundleIdentifier;
  }

  const projectName = xcodeProject.name.replace(
    /\.(xcworkspace|xcodeproj)$/,
    "",
  );
  const pbxprojPath = path.join(
    projectRoot,
    IOS_DIR_NAME,
    `${projectName}.xcodeproj`,
    "project.pbxproj",
  );

  if (fs.existsSync(pbxprojPath)) {
    try {
      const content = fs.readFileSync(pbxprojPath, "utf-8");
      const match = content.match(
        /PRODUCT_BUNDLE_IDENTIFIER\s*=\s*"?([^";]+)"?/,
      );
      if (match) {
        return match[1];
      }
    } catch {
      // Falls through to the default.
    }
  }

  return `com.example.${projectName.toLowerCase().replace(/[^a-z0-9]/g, "")}`;
}

function createExportOptionsPlist(
  options: BuildOptions,
  outputDir: string,
): string {
  const plistPath = path.join(outputDir, "ExportOptions.plist");

  const exportMethod = options.simulator
    ? "development"
    : options.skipCredentials
      ? "development"
      : "ad-hoc";

  const plistContent = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>method</key>
    <string>${exportMethod}</string>
    <key>signingStyle</key>
    <string>automatic</string>
    <key>stripSwiftSymbols</key>
    <true/>
    <key>compileBitcode</key>
    <false/>
</dict>
</plist>`;

  try {
    fs.writeFileSync(plistPath, plistContent);

    if (!fs.existsSync(plistPath)) {
      throw new Error("Failed to write ExportOptions.plist");
    }

    return plistPath;
  } catch (error) {
    log.error(
      `Failed to create export options: ${error instanceof Error ? error.message : "Unknown error"}`,
    );
    throw error;
  }
}

function runXcodeBuildCommand(
  args: string[],
  options: BuildOptions,
  errorContext: string,
): void {
  log.info(`xcodebuild ${args.join(" ")}`);

  const result = spawnSync("xcodebuild", args, {
    cwd: sanitizePath(path.join(options.projectRoot, IOS_DIR_NAME)),
    stdio: options.verbose ? "inherit" : "pipe",
    maxBuffer: MAX_BUILD_BUFFER,
    timeout: options.noTimeout ? undefined : options.buildTimeout,
    env: {
      ...process.env,
      EXPO_TV: process.env.EXPO_TV,
    },
  });

  if (result.status !== 0) {
    log.error(`${errorContext} failed`);
    if (!options.verbose && result.stderr) {
      const stderr = result.stderr.toString();
      const stdout = result.stdout?.toString() || "";
      displayBuildError(stderr, stdout);
      log.info("Run with --verbose to see full build output");
    } else if (!options.verbose) {
      log.info(
        "No detailed error output available. Run with --verbose to see more.",
      );
    }
    process.exit(1);
  }
}

/** Archive and export an IPA, or build a .app for the simulator. */
async function runProductionBuild(options: BuildOptions): Promise<void> {
  log.step("Production Build Mode");
  console.log(
    `  Building ${options.simulator ? "Simulator" : "Device"} artifact...`,
  );
  console.log("");

  const xcodeProject = findXcodeProject(options.projectRoot);
  log.info(`Found Xcode project: ${xcodeProject.name}`);

  const scheme = resolveScheme(xcodeProject, options.scheme);
  log.info(`Using scheme: ${scheme}`);

  const bundleId = getBundleIdentifier(options.projectRoot, xcodeProject);
  log.info(`Bundle ID: ${bundleId}`);

  if (options.install) {
    installPods(options.projectRoot);
  }

  const outputDir = options.output
    ? path.dirname(options.output)
    : path.join(options.projectRoot, "build");

  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const archivePath = path.join(outputDir, `${scheme}.xcarchive`);
  const projectOrWorkspaceFlag = xcodeProject.isWorkspace
    ? "-workspace"
    : "-project";

  if (options.simulator) {
    log.step("Building for Simulator...");

    const buildArgs = [
      projectOrWorkspaceFlag,
      sanitizePath(xcodeProject.path),
      "-scheme",
      scheme,
      "-configuration",
      options.configuration,
      "-sdk",
      "iphonesimulator",
      "-derivedDataPath",
      sanitizePath(path.join(outputDir, "DerivedData")),
      "ONLY_ACTIVE_ARCH=NO",
      "CODE_SIGNING_ALLOWED=NO",
      "build",
    ];

    if (options.clean) {
      buildArgs.unshift("clean");
    }

    runXcodeBuildCommand(buildArgs, options, "Simulator build");

    const derivedDataPath = path.join(outputDir, "DerivedData");
    const productsPath = path.join(derivedDataPath, "Build", "Products");

    let appPath: string | null = null;

    if (fs.existsSync(productsPath)) {
      const configDir = fs
        .readdirSync(productsPath)
        .find((d: string) => d.includes("iphonesimulator"));
      if (configDir) {
        const configPath = path.join(productsPath, configDir);
        const appName = fs
          .readdirSync(configPath)
          .find((f: string) => f.endsWith(".app"));
        if (appName) {
          appPath = path.join(configPath, appName);
        }
      }
    }

    if (appPath && fs.existsSync(appPath)) {
      const finalPath = sanitizePath(
        options.output || path.join(outputDir, `${scheme}.app`),
        options.projectRoot,
      );
      if (fs.existsSync(finalPath)) {
        fs.rmSync(finalPath, { recursive: true });
      }
      fs.cpSync(sanitizePath(appPath), finalPath, {
        recursive: true,
      });

      console.log("");
      log.success("Simulator build complete!");
      log.info(`Output: ${finalPath}`);
    } else {
      log.warn("Build completed but .app not found");
    }
  } else {
    log.step("Creating Archive...");

    const archiveArgs = [
      projectOrWorkspaceFlag,
      sanitizePath(xcodeProject.path),
      "-scheme",
      scheme,
      "-configuration",
      options.configuration,
      "-archivePath",
      sanitizePath(archivePath),
      "archive",
    ];

    if (!options.skipCredentials) {
      archiveArgs.push(
        "CODE_SIGN_STYLE=Automatic",
        "-allowProvisioningUpdates",
      );
    } else {
      archiveArgs.push("CODE_SIGNING_ALLOWED=NO", "CODE_SIGNING_REQUIRED=NO");
    }

    if (options.clean) {
      archiveArgs.unshift("clean");
    }

    runXcodeBuildCommand(archiveArgs, options, "Archive creation");

    if (!fs.existsSync(archivePath)) {
      log.error("Archive was not created");
      process.exit(1);
    }

    log.success(`Archive created: ${archivePath}`);

    if (!options.skipCredentials) {
      log.step("Exporting IPA...");

      const exportDir = path.join(outputDir, "export");
      if (!fs.existsSync(exportDir)) {
        fs.mkdirSync(exportDir, { recursive: true });
      }

      const exportPlistPath = createExportOptionsPlist(options, outputDir);

      const exportArgs = [
        "-exportArchive",
        "-archivePath",
        sanitizePath(archivePath),
        "-exportPath",
        sanitizePath(exportDir),
        "-exportOptionsPlist",
        sanitizePath(exportPlistPath),
        "-allowProvisioningUpdates",
      ];

      runXcodeBuildCommand(exportArgs, options, "IPA export");

      const ipaFile = fs
        .readdirSync(exportDir)
        .find((f: string) => f.endsWith(".ipa"));
      if (ipaFile) {
        const ipaPath = path.join(exportDir, ipaFile);
        const finalPath = sanitizePath(
          options.output || path.join(outputDir, `${scheme}.ipa`),
          options.projectRoot,
        );

        if (finalPath !== ipaPath) {
          fs.copyFileSync(ipaPath, finalPath);
        }

        console.log("");
        log.success("Production build complete!");
        log.info(`IPA: ${finalPath}`);
        log.info(`Archive: ${archivePath}`);
      } else {
        log.warn("IPA not found in export directory");
        log.info(`Archive available at: ${archivePath}`);
      }
    } else {
      // Unsigned: the IPA is zipped from the archive by hand.
      log.step("Creating unsigned IPA from archive...");

      const productsPath = path.join(archivePath, "Products", "Applications");
      if (!fs.existsSync(productsPath)) {
        log.error("Could not find Products/Applications in archive");
        log.info(`Archive available at: ${archivePath}`);
        process.exit(1);
      }

      const appName = fs
        .readdirSync(productsPath)
        .find((f: string) => f.endsWith(".app"));
      if (!appName) {
        log.error("Could not find .app in archive");
        log.info(`Archive available at: ${archivePath}`);
        process.exit(1);
      }

      const appPath = path.join(productsPath, appName);
      const payloadDir = path.join(outputDir, "Payload");
      const ipaPath = sanitizePath(
        options.output || path.join(outputDir, `${scheme}.ipa`),
        options.projectRoot,
      );

      if (fs.existsSync(payloadDir)) {
        fs.rmSync(payloadDir, { recursive: true });
      }
      fs.mkdirSync(payloadDir, { recursive: true });

      log.info("Copying app to Payload folder...");
      fs.cpSync(
        sanitizePath(appPath),
        path.join(payloadDir, path.basename(appPath)),
        {
          recursive: true,
        },
      );

      log.info("Creating IPA...");
      const safeOutputDir = sanitizePath(outputDir);
      const safeIpaPath = ipaPath; // Already sanitized above

      // /usr/bin/zip, for compatibility.
      const zipArgs = ["-r", "-y", safeIpaPath, "Payload"];

      const zipResult = spawnSync("zip", zipArgs, {
        cwd: safeOutputDir, // Run zip from output dir so Payload is at root of archive
        stdio: options.verbose ? "inherit" : "pipe",
        env: { ...process.env },
      });

      if (zipResult.status !== 0) {
        log.error("Failed to create IPA");
        if (!options.verbose) {
          console.error(zipResult.stderr?.toString());
        }
        process.exit(1);
      }

      fs.rmSync(payloadDir, { recursive: true });

      console.log("");
      log.success("Unsigned IPA created!");
      log.info(`IPA: ${ipaPath}`);
      log.info(`Archive: ${archivePath}`);
      log.warn(
        "Note: This IPA is unsigned and cannot be installed on devices without signing.",
      );
    }
  }
}

async function main(): Promise<void> {
  assertPlatform();

  const options = parseArgs(process.argv);

  console.log("\n");
  log.step("Standalone iOS Build Script");
  console.log(`  EXPO_TV=${process.env.EXPO_TV || "not set"}`);
  console.log(`  Mode: ${options.production ? "Production" : "Development"}`);
  console.log(`  Configuration: ${options.configuration}`);
  console.log(`  Project Root: ${options.projectRoot}`);
  console.log("\n");

  if (options.production) {
    await runProductionBuild(options);
    return;
  }

  const xcodeProject = findXcodeProject(options.projectRoot);
  log.info(`Found Xcode project: ${xcodeProject.name}`);

  const scheme = resolveScheme(xcodeProject, options.scheme);
  log.info(`Using scheme: ${scheme}`);

  const device = resolveDevice(options.device);
  log.info(`Target device: ${device.name} (${device.udid})`);

  if (options.install) {
    installPods(options.projectRoot);
  }

  const buildArgs = getXcodeBuildArgs(xcodeProject, scheme, device, options);
  const env = getProcessEnv(options);
  try {
    const buildOutput = await runXcodeBuild(buildArgs, env, options.verbose);

    const binaryPath = extractBinaryPath(buildOutput);

    if (binaryPath && fs.existsSync(binaryPath)) {
      log.success(`Built app at: ${binaryPath}`);

      if (options.bundler && options.configuration === "Debug") {
        startMetroBundler(options.projectRoot, options.port);
      }

      await launchApp(binaryPath, device);

      console.log("\n");
      log.success("Build complete!");

      if (options.bundler) {
        log.info("Metro bundler is running. Press Ctrl+C to stop.");
      }
    } else {
      log.warn("Built successfully but could not locate app binary");
      log.info("Check the Xcode build output for the .app location");
    }
  } catch (_error) {
    log.error("Development build failed");
    process.exit(1);
  }
}

main().catch((error) => {
  log.error(error.message);
  process.exit(1);
});
