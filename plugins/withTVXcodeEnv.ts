import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { type ConfigPlugin, withDangerousMod } from "expo/config-plugins";

/**
 * Writes EXPO_TV=1 and NODE_BINARY to .xcode.env.local on TV builds, so a build
 * started from Xcode bundles for TV, and finds node under nvm, whose shell
 * functions Xcode cannot run.
 */
const withTVXcodeEnv: ConfigPlugin = (config) => {
  if (process.env.EXPO_TV !== "1") {
    return config;
  }

  return withDangerousMod(config, [
    "ios",
    async (config) => {
      const iosPath = path.join(config.modRequest.projectRoot, "ios");
      const xcodeEnvLocalPath = path.join(iosPath, ".xcode.env.local");

      // No exists-check, so nothing races between check and read. Only a
      // missing file starts fresh; another read error must not rebuild it.
      let content = "";
      try {
        content = fs.readFileSync(xcodeEnvLocalPath, "utf-8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
          throw error;
        }
      }

      let modified = false;

      if (!content.includes("export NODE_BINARY=")) {
        const nodePath = getNodeBinaryPath();
        if (nodePath) {
          if (content.length > 0 && !content.endsWith("\n")) {
            content += "\n";
          }
          content += `export NODE_BINARY=${nodePath}\n`;
          modified = true;
          console.log(
            `[withTVXcodeEnv] Added NODE_BINARY=${nodePath} to .xcode.env.local`,
          );
        }
      }

      const expoTvExport = "export EXPO_TV=1";
      if (!content.includes(expoTvExport)) {
        if (content.length > 0 && !content.endsWith("\n")) {
          content += "\n";
        }
        content += `${expoTvExport}\n`;
        modified = true;
        console.log("[withTVXcodeEnv] Added EXPO_TV=1 to .xcode.env.local");
      }

      if (modified) {
        fs.writeFileSync(xcodeEnvLocalPath, content);
      }

      return config;
    },
  ]);
};

function getNodeBinaryPath(): string | null {
  try {
    const directPath = execSync("which node 2>/dev/null", {
      encoding: "utf-8",
    }).trim();
    if (directPath && fs.existsSync(directPath)) {
      return directPath;
    }
  } catch {}

  try {
    const nvmPath = execSync(
      'bash -c "source ~/.nvm/nvm.sh 2>/dev/null && which node"',
      { encoding: "utf-8" },
    ).trim();
    if (nvmPath && fs.existsSync(nvmPath)) {
      return nvmPath;
    }
  } catch {}

  const homeDir = process.env.HOME || process.env.USERPROFILE;
  if (homeDir) {
    const nvmVersionsDir = path.join(homeDir, ".nvm", "versions", "node");
    if (fs.existsSync(nvmVersionsDir)) {
      const versions = fs.readdirSync(nvmVersionsDir).sort().reverse();
      for (const version of versions) {
        const nodeBin = path.join(nvmVersionsDir, version, "bin", "node");
        if (fs.existsSync(nodeBin)) {
          return nodeBin;
        }
      }
    }
  }

  return null;
}

export default withTVXcodeEnv;
