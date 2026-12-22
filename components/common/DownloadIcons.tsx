import { tide } from "@/design/colors";
import { HeaderIcon } from "./HeaderIcon";

/** Stable component types for `DownloadItems`: inline ones remount and flicker on every update. */
export const SingleItemDownloadIcon = () => <HeaderIcon name='downloads' />;
export const SingleItemDownloadedIcon = () => (
  <HeaderIcon name='downloaded' tintColor={tide.accentText} />
);

const SEASON_ICON_SIZE = 18;

export const SeasonDownloadIcon = () => (
  <HeaderIcon name='downloads' size={SEASON_ICON_SIZE} />
);
export const SeasonDownloadedIcon = () => (
  <HeaderIcon
    name='downloaded'
    tintColor={tide.accentText}
    size={SEASON_ICON_SIZE}
  />
);
