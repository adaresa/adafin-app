// Every SF Symbol here must exist in iOS 16 (the deployment target is 16.4): a newer one renders as a blank box.

import { Feather } from "@expo/vector-icons";
import { SymbolView } from "expo-symbols";
import { symbolWeight } from "@/design/symbolFill";
import { HEADER_ICON_SIZE } from "./HeaderButton";

// Names in a past tense (`favorited`, `watchlisted`, `played`) are a toggle's "on" state.
// A `.fill` symbol draws filled on Android too (`symbolWeight`), so a pair can share its Android name.
const HEADER_ICONS = {
  // No `ios` entry: Cast is a Google mark with no SF Symbol, so iOS uses the Feather fallback.
  cast: { android: "cast" },
  castConnected: { android: "cast_connected" },
  account: { ios: "person.crop.circle", android: "account_circle" },
  sessions: { ios: "play.circle", android: "play_circle" },
  settings: { ios: "gearshape", android: "settings" },
  // `downloaded` is the filled `downloads`, not a tick: a tick reads as a finished transfer.
  downloads: { ios: "arrow.down.circle", android: "download" },
  downloaded: {
    ios: "arrow.down.circle.fill",
    android: "download_for_offline",
  },
  queued: { ios: "hourglass", android: "hourglass" },
  remoteSession: { ios: "play.rectangle", android: "personal_video" },
  played: { ios: "checkmark.circle.fill", android: "check_circle" },
  unplayed: { ios: "checkmark.circle", android: "check_circle" },
  favorited: { ios: "heart.fill", android: "favorite" },
  favorite: { ios: "heart", android: "favorite_border" },
  watchlisted: { ios: "bookmark.fill", android: "bookmark" },
  watchlist: { ios: "bookmark", android: "bookmark_border" },
  more: { ios: "ellipsis", android: "more_horiz" },
  add: { ios: "plus", android: "add" },
  edit: { ios: "pencil", android: "edit" },
  delete: { ios: "trash", android: "delete" },
  trailer: { ios: "film", android: "movie" },
  play: { ios: "play.fill", android: "play_arrow" },
  shuffle: { ios: "shuffle", android: "shuffle" },
  back: { ios: "chevron.backward", android: "chevron_backward" },
} as const;

export type HeaderIconName = keyof typeof HEADER_ICONS;

// Feather glyphs for entries above that omit a platform.
const FALLBACK_GLYPHS: Partial<
  Record<HeaderIconName, keyof typeof Feather.glyphMap>
> = {
  cast: "cast",
  castConnected: "cast",
};

interface Props {
  name: HeaderIconName;
  /** Defaults to white; pass a colour to signal a toggle's "on" state. */
  tintColor?: string;
  /** Only override for icons rendered outside a header. */
  size?: number;
}

export const HeaderIcon: React.FC<Props> = ({
  name,
  tintColor = "white",
  size = HEADER_ICON_SIZE,
}) => {
  const fallbackGlyph = FALLBACK_GLYPHS[name];
  const icon: { ios?: string } = HEADER_ICONS[name];

  return (
    <SymbolView
      name={HEADER_ICONS[name]}
      weight={symbolWeight(icon.ios)}
      size={size}
      tintColor={tintColor}
      resizeMode='scaleAspectFit'
      fallback={
        fallbackGlyph ? (
          <Feather name={fallbackGlyph} size={size} color={tintColor} />
        ) : undefined
      }
    />
  );
};
