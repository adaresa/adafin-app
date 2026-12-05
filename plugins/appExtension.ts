import type { ExpoConfig } from "expo/config";

interface AppExtensionConfig {
  targetName: string;
  bundleIdentifier: string;
  entitlements: Record<string, string[]>;
}

export function getBundleIdentifier(config: ExpoConfig): string {
  return config.ios?.bundleIdentifier || "com.kvaus.adafin";
}

// The xcode project object has no usable typings — keep `any` here.
export function getBuildConfigurations(
  project: any,
  configurationListId: string,
) {
  const configurationList =
    project.hash.project.objects.XCConfigurationList[configurationListId];

  if (!configurationList?.buildConfigurations) return [];

  const buildConfigurations = project.pbxXCBuildConfigurationSection();
  return configurationList.buildConfigurations
    .map((config: { value: string }) => buildConfigurations[config.value])
    .filter(Boolean);
}

/** A list that holds `entry`, the same list when it already does. */
export function ensureEntry(value: unknown, entry: string): string[] {
  const entries = Array.isArray(value) ? value : [];
  return entries.includes(entry) ? entries : [...entries, entry];
}

/**
 * Declares the extension to EAS so it signs it. Reruns replace the target's
 * own entry and keep the other extensions.
 */
export function addEasAppExtension(
  config: ExpoConfig,
  extensionConfig: AppExtensionConfig,
): void {
  const appExtensions = config.extra?.eas?.build?.experimental?.ios
    ?.appExtensions as unknown;
  const extensions: AppExtensionConfig[] = Array.isArray(appExtensions)
    ? appExtensions
    : [];
  const existingIndex = extensions.findIndex(
    (appExtension) => appExtension?.targetName === extensionConfig.targetName,
  );

  config.extra = {
    ...config.extra,
    eas: {
      ...config.extra?.eas,
      build: {
        ...config.extra?.eas?.build,
        experimental: {
          ...config.extra?.eas?.build?.experimental,
          ios: {
            ...config.extra?.eas?.build?.experimental?.ios,
            appExtensions:
              existingIndex === -1
                ? [...extensions, extensionConfig]
                : extensions.map((appExtension, index) =>
                    index === existingIndex ? extensionConfig : appExtension,
                  ),
          },
        },
      },
    },
  };
}
