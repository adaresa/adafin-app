// The music notification's link; Expo Router would open it as a library id.
const MUSIC_PLAYER_LINK = /^trackplayer:/i;

const ROOT_LINK = /^(?:[a-z][a-z0-9+.-]*:\/\/)?\/?$/i;

// The root path's redirect to Home mounts the tabs layout twice, rerunning its effects.
export const LAUNCH_PATH = "/(auth)/(tabs)/(home)";

/** For app/+native-intent.ts: null leaves the app where it was. */
export const redirectSystemPath = ({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null => {
  if (MUSIC_PLAYER_LINK.test(path)) return null;
  if (initial && ROOT_LINK.test(path)) return LAUNCH_PATH;
  return path;
};
