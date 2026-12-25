import { readdirSync } from "node:fs";
import path from "node:path";
import { type ConfigPlugin, withXcodeProject } from "expo/config-plugins";
import {
  addEasAppExtension,
  getBuildConfigurations,
  getBundleIdentifier,
} from "./appExtension";

const TARGET_NAME = "AdafinWatch";
const SOURCE_DIR = "../targets/AdafinWatch";
const DEPLOYMENT_TARGET = "10.0";

/**
 * Adds the Apple Watch app, a remote for the TV. The iPhone app carries it inside, and a watch
 * installs it from there. Its Swift is no part of the fingerprint (fingerprint.config.js): the
 * iPhone's JavaScript never meets it.
 */
const withWatchApp: ConfigPlugin = (config) => {
  const bundleIdentifier = `${getBundleIdentifier(config)}.watchkitapp`;

  addEasAppExtension(config, {
    targetName: TARGET_NAME,
    bundleIdentifier,
    entitlements: {},
  });

  return withXcodeProject(config, (config) => {
    const project = config.modResults;
    if (project.pbxTargetByName(TARGET_NAME)) return config;

    // Without these two lists in the project, the library adds no dependency and says nothing.
    const { objects } = project.hash.project;
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};
    // Also adds the phase that embeds it in the iPhone app, and the dependency on it.
    const target = project.addTarget(
      TARGET_NAME,
      "watch2_app",
      TARGET_NAME,
      bundleIdentifier,
    );
    // That type is from when a watch app was two targets; since Xcode 14 it is one, a plain app.
    target.pbxNativeTarget.productType = '"com.apple.product-type.application"';

    const swift = readdirSync(
      path.join(config.modRequest.projectRoot, "targets", TARGET_NAME),
    )
      .filter((file) => file.endsWith(".swift"))
      .sort();
    project.addBuildPhase(
      swift.map((file) => `${SOURCE_DIR}/${file}`),
      "PBXSourcesBuildPhase",
      "Sources",
      target.uuid,
    );
    project.addBuildPhase(
      [`${SOURCE_DIR}/Assets.xcassets`],
      "PBXResourcesBuildPhase",
      "Resources",
      target.uuid,
    );
    project.addBuildPhase(
      [],
      "PBXFrameworksBuildPhase",
      "Frameworks",
      target.uuid,
    );

    for (const buildConfig of getBuildConfigurations(
      project,
      target.pbxNativeTarget.buildConfigurationList,
    )) {
      buildConfig.buildSettings = {
        ...buildConfig.buildSettings,
        ASSETCATALOG_COMPILER_APPICON_NAME: "AppIcon",
        ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME: "AccentColor",
        CURRENT_PROJECT_VERSION: config.ios?.buildNumber || "1",
        GENERATE_INFOPLIST_FILE: "NO",
        INFOPLIST_FILE: `${SOURCE_DIR}/Info.plist`,
        LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks"',
        MARKETING_VERSION: config.version || "1.0",
        PRODUCT_BUNDLE_IDENTIFIER: bundleIdentifier,
        SDKROOT: "watchos",
        SKIP_INSTALL: "YES",
        SUPPORTED_PLATFORMS: '"watchos watchsimulator"',
        SWIFT_VERSION: "5.9",
        TARGETED_DEVICE_FAMILY: "4",
        WATCHOS_DEPLOYMENT_TARGET: DEPLOYMENT_TARGET,
      };
    }

    return config;
  });
};

export default withWatchApp;
