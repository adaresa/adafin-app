// Lets Node load the TypeScript plugins app.json references.
import "tsx/cjs";
import { execFileSync } from "node:child_process";
import type { ConfigContext, ExpoConfig } from "expo/config";
import { ADAFIN_FEATURES } from "./constants/Features";

// Build metadata for `extra.build` (utils/version.ts), from EAS, then GitHub
// Actions, then EXPO_PUBLIC_*, then local git.
const git = (args: string[]): string | null => {
  try {
    return execFileSync("git", args, { stdio: ["ignore", "pipe", "ignore"] })
      .toString()
      .trim();
  } catch {
    return null;
  }
};

const buildMeta = {
  commit:
    (
      process.env.EAS_BUILD_GIT_COMMIT_HASH ||
      process.env.GITHUB_SHA ||
      process.env.EXPO_PUBLIC_GIT_COMMIT ||
      git(["rev-parse", "HEAD"]) ||
      ""
    ).slice(0, 7) || null,
  branch:
    process.env.EAS_BUILD_GIT_BRANCH ||
    process.env.GITHUB_HEAD_REF ||
    process.env.GITHUB_REF_NAME ||
    process.env.EXPO_PUBLIC_GIT_BRANCH ||
    git(["rev-parse", "--abbrev-ref", "HEAD"]) ||
    null,
  profile:
    process.env.EAS_BUILD_PROFILE ||
    process.env.EXPO_PUBLIC_BUILD_PROFILE ||
    null,
  // Maps a sideloaded CI build back to its Actions run.
  runNumber:
    process.env.GITHUB_RUN_NUMBER ||
    process.env.EXPO_PUBLIC_GIT_RUN_NUMBER ||
    null,
  builtAt: new Date().toISOString(),
};

export default ({ config }: ConfigContext): ExpoConfig => {
  // Where a server serves the browser build: "/adafin/web/app".
  if (process.env.WEB_BASE_PATH) {
    config.experiments = {
      ...config.experiments,
      baseUrl: process.env.WEB_BASE_PATH,
    };
  }

  if (process.env.EXPO_TV !== "1") {
    config.plugins?.push("expo-background-task");

    // F007D354 is Jellyfin's own Cast receiver, which authenticates and
    // reports playback, so casts reach the dashboard and watch history.
    config.plugins?.push([
      "./plugins/withCast.ts",
      { receiverAppId: "F007D354" },
    ]);

    // <iphone-only: fingerprint.config.js>
    // The Apple Watch app, for modules/watch-link.
    config.plugins?.push("./plugins/withWatchApp.ts");
    // iOS shows an app only the network services it names: Android TV's remote,
    // for modules/tv-link. withCast adds its own.
    config.ios = {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSBonjourServices: ["_androidtvremote2._tcp"],
      },
    };
    // </iphone-only>

    // Only for the TV sign-in QR code, which is off. Turning it on also takes
    // expo-camera out of package.json's autolinking exclude.
    if (ADAFIN_FEATURES.tvQrSignIn) {
      config.plugins?.push([
        "expo-camera",
        {
          cameraPermission:
            "Adafin uses the camera only to scan the sign-in QR code on your TV, so you can sign the TV in from this phone.",
          recordAudioAndroid: false,
        },
      ]);
    }
  } else {
    // The launcher's tile. Set here, not in app.json, whose every word is in
    // the phones' fingerprint.
    config.plugins = config.plugins?.map((plugin) =>
      Array.isArray(plugin) && plugin[0] === "@react-native-tvos/config-tv"
        ? [
            plugin[0],
            { ...plugin[1], androidTVBanner: "./assets/images/tv-banner.png" },
          ]
        : plugin,
    );
  }

  // TODO: app.json has no `ios.appleTeamId` yet.

  const androidConfig: { googleServicesFile?: string } = {};
  if (process.env.GOOGLE_SERVICES_JSON) {
    androidConfig.googleServicesFile = process.env.GOOGLE_SERVICES_JSON;
  }

  config.extra = { ...config.extra, build: buildMeta };

  return {
    ...(Object.keys(androidConfig).length > 0 && { android: androidConfig }),
    ...config,
  } as ExpoConfig;
};
