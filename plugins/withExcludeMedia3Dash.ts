import { type ConfigPlugin, withAppBuildGradle } from "expo/config-plugins";

/** The Media3 release the local players declare. */
export const MEDIA3_VERSION = "1.11.1";

// track-player's DASH, SmoothStreaming and RTSP artifacts, which nothing in the app plays.
const EXCLUSIONS = `
configurations.all {
    // Exclude duplicate media3 modules to avoid conflict between react-native-video and react-native-track-player
    exclude group: 'androidx.media3', module: 'media3-exoplayer-dash'
    exclude group: 'androidx.media3', module: 'media3-exoplayer-smoothstreaming'
    exclude group: 'androidx.media3', module: 'media3-exoplayer-rtsp'
}
`;

const ALIGNMENT_REASON =
  "one Media3 release for the players and the music queue";

const ALIGNMENT = `
configurations.all {
    resolutionStrategy.eachDependency { details ->
        if (details.requested.group == 'androidx.media3') {
            details.useVersion '${MEDIA3_VERSION}'
            details.because '${ALIGNMENT_REASON}'
        }
    }
}
`;

const ALIGNED_VERSION = new RegExp(
  `details\\.useVersion '[^']*'(\\s*details\\.because '${ALIGNMENT_REASON}')`,
);

/**
 * Adds the Media3 blocks to build.gradle once each. Gradle would mix the
 * players' Media3 with track-player's older one, so every androidx.media3
 * artifact is aligned on MEDIA3_VERSION. A build file from an earlier prebuild
 * gets what it lacks, or the current release in place of an older one.
 */
export const alignMedia3 = (contents: string): string => {
  if (ALIGNED_VERSION.test(contents)) {
    contents = contents.replace(
      ALIGNED_VERSION,
      `details.useVersion '${MEDIA3_VERSION}'$1`,
    );
  }
  const blocks =
    (contents.includes("media3-exoplayer-dash") ? "" : EXCLUSIONS) +
    (ALIGNED_VERSION.test(contents) ? "" : ALIGNMENT);
  const dependenciesIndex = contents.indexOf("dependencies {");
  if (!blocks || dependenciesIndex === -1) return contents;
  return `${contents.slice(0, dependenciesIndex)}${blocks}\n${contents.slice(dependenciesIndex)}`;
};

const withExcludeMedia3Dash: ConfigPlugin = (config) =>
  withAppBuildGradle(config, (config) => {
    config.modResults.contents = alignMedia3(config.modResults.contents);
    return config;
  });

export default withExcludeMedia3Dash;
