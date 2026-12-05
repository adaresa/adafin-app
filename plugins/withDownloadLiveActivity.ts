import type { ExpoConfig } from "expo/config";
import {
  type ConfigPlugin,
  withEntitlementsPlist,
  withInfoPlist,
  withXcodeProject,
} from "expo/config-plugins";
import {
  addEasAppExtension,
  ensureEntry,
  getBuildConfigurations,
  getBundleIdentifier,
} from "./appExtension";

const EXTENSION_TARGET_NAME = "StreamyfinDownloadActivity";
const TARGET_SOURCE_DIR = "../targets/StreamyfinDownloadActivity";
// Also compiled into the app's BackgroundDownloader pod: ActivityKit matches
// on the unqualified type name, so two Swift modules can share the file.
const SHARED_ATTRIBUTES_SOURCE =
  "../modules/background-downloader/ios/DownloadActivityAttributes.swift";
const APP_GROUP_INFO_PLIST_KEY = "StreamyfinDownloadsAppGroupIdentifier";

function getAppGroupIdentifier(config: ExpoConfig): string {
  return `group.${getBundleIdentifier(config)}.downloads`;
}

/** Adds the WidgetKit extension that renders the download Live Activity. Phone only: tvOS has no ActivityKit. */
const withDownloadLiveActivity: ConfigPlugin = (config) => {
  if (process.env.EXPO_TV === "1") {
    return config;
  }

  const appGroupIdentifier = getAppGroupIdentifier(config);
  const bundleIdentifier = getBundleIdentifier(config);
  const extensionBundleIdentifier = `${bundleIdentifier}.downloadactivity`;

  addEasAppExtension(config, {
    targetName: EXTENSION_TARGET_NAME,
    bundleIdentifier: extensionBundleIdentifier,
    entitlements: {
      "com.apple.security.application-groups": [appGroupIdentifier],
    },
  });

  config = withInfoPlist(config, (config) => {
    config.modResults[APP_GROUP_INFO_PLIST_KEY] = appGroupIdentifier;

    // iOS 26 continued processing task; the identifier must be declared here.
    config.modResults.BGTaskSchedulerPermittedIdentifiers = ensureEntry(
      config.modResults.BGTaskSchedulerPermittedIdentifiers,
      `${bundleIdentifier}.downloads`,
    );
    config.modResults.UIBackgroundModes = ensureEntry(
      config.modResults.UIBackgroundModes,
      "processing",
    );

    return config;
  });

  config = withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.security.application-groups"] = ensureEntry(
      config.modResults["com.apple.security.application-groups"],
      appGroupIdentifier,
    );
    return config;
  });

  return withXcodeProject(config, (config) => {
    const project = config.modResults;

    if (project.pbxTargetByName(EXTENSION_TARGET_NAME)) {
      return config;
    }

    const mainTargetUuid = project.getFirstTarget().uuid;

    // "app_extension" also adds the Copy Files phase that embeds the .appex.
    const target = project.addTarget(
      EXTENSION_TARGET_NAME,
      "app_extension",
      EXTENSION_TARGET_NAME,
      extensionBundleIdentifier,
    );

    project.addBuildPhase(
      [
        `${TARGET_SOURCE_DIR}/StreamyfinDownloadActivityBundle.swift`,
        `${TARGET_SOURCE_DIR}/DownloadActivityWidget.swift`,
        SHARED_ATTRIBUTES_SOURCE,
      ],
      "PBXSourcesBuildPhase",
      "Sources",
      target.uuid,
    );
    project.addBuildPhase(
      ["WidgetKit.framework", "SwiftUI.framework", "ActivityKit.framework"],
      "PBXFrameworksBuildPhase",
      "Frameworks",
      target.uuid,
    );

    // Explicit, so the .appex is always built before the app copies it.
    project.addTargetDependency(mainTargetUuid, [target.uuid]);

    const buildConfigurations = getBuildConfigurations(
      project,
      target.pbxNativeTarget.buildConfigurationList,
    );

    for (const buildConfig of buildConfigurations) {
      buildConfig.buildSettings = {
        ...buildConfig.buildSettings,
        CODE_SIGN_ENTITLEMENTS: `${TARGET_SOURCE_DIR}/${EXTENSION_TARGET_NAME}.entitlements`,
        APPLICATION_EXTENSION_API_ONLY: "YES",
        CURRENT_PROJECT_VERSION: config.ios?.buildNumber || "1",
        GENERATE_INFOPLIST_FILE: "NO",
        INFOPLIST_FILE: `${TARGET_SOURCE_DIR}/Info.plist`,
        // Live Activities need 16.2.
        IPHONEOS_DEPLOYMENT_TARGET:
          buildConfig.buildSettings.IPHONEOS_DEPLOYMENT_TARGET || "16.4",
        MARKETING_VERSION: config.version || "1.0",
        PRODUCT_BUNDLE_IDENTIFIER: extensionBundleIdentifier,
        PRODUCT_NAME: `"${EXTENSION_TARGET_NAME}"`,
        SDKROOT: "iphoneos",
        SKIP_INSTALL: "YES",
        SWIFT_VERSION: "5.9",
        DOWNLOADS_APP_GROUP_IDENTIFIER: appGroupIdentifier,
        SUPPORTED_PLATFORMS: '"iphoneos iphonesimulator"',
        TARGETED_DEVICE_FAMILY: '"1,2"',
      };
    }

    return config;
  });
};

export default withDownloadLiveActivity;
