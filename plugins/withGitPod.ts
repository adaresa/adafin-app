import { type ConfigPlugin, withPodfile } from "expo/config-plugins";

interface GitPodOptions {
  podName: string;
  podspecUrl: string;
}

const withGitPod: ConfigPlugin<GitPodOptions> = (
  config,
  { podName, podspecUrl },
) => {
  return withPodfile(config, (config) => {
    const podLine = `  pod '${podName}', :podspec => '${podspecUrl}'`;

    // Drop any declaration of this pod first: comparing whole lines left the old
    // one beside a new podspec URL, and `pod install` failed on two sources.
    const escapedName = podName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const existingPod = new RegExp(
      `^[ \\t]*pod ['"]${escapedName}['"].*$\\n?`,
      "gm",
    );
    const podfile = config.modResults.contents.replace(existingPod, "");

    config.modResults.contents = podfile.replace(
      "use_expo_modules!",
      `use_expo_modules!\n${podLine}`,
    );

    return config;
  });
};

export default withGitPod;
