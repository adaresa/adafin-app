/**
 * Tide's glyphs (design brief §5.3): SF Symbols on iOS, Material Symbols on
 * Android, regular weight, as upstream's `HeaderIcon` draws them. Names are
 * semantic, so swapping a glyph is a one-line change here. Every SF Symbol
 * here exists in iOS 16 (the deployment target is 16.4).
 */
import { SymbolView } from "expo-symbols";
import type { StyleProp, ViewStyle } from "react-native";
import { tide } from "../colors";

const ICONS = {
  /** Kind markers. */
  show: { ios: "tv", android: "tv" },
  movie: { ios: "film", android: "movie" },
  manhwa: { ios: "book", android: "menu_book" },
  chevronRight: { ios: "chevron.right", android: "chevron_right" },
  chevronDown: { ios: "chevron.down", android: "expand_more" },
  close: { ios: "xmark", android: "close" },
  check: { ios: "checkmark", android: "check" },
  add: { ios: "plus", android: "add" },
  play: { ios: "play.fill", android: "play_arrow" },
  favorite: { ios: "heart", android: "favorite_border" },
  list: { ios: "list.bullet", android: "list" },
  grid: { ios: "square.grid.2x2", android: "grid_view" },
  person: { ios: "person", android: "person" },
  more: { ios: "ellipsis", android: "more_horiz" },
  sparkle: { ios: "sparkles", android: "auto_awesome" },
  offline: { ios: "wifi.slash", android: "wifi_off" },
  download: { ios: "arrow.down.circle", android: "download" },
  /** The account sheet's rows (M8). */
  settings: { ios: "gearshape", android: "settings" },
  switchAccount: { ios: "person.2", android: "switch_account" },
  sessions: { ios: "play.rectangle.on.rectangle", android: "devices" },
  watchlist: { ios: "list.star", android: "checklist" },
  signOut: {
    ios: "rectangle.portrait.and.arrow.right",
    android: "logout",
  },
  /** Watch's chips and library rows, Read's search (M10). */
  search: { ios: "magnifyingglass", android: "search" },
  liveTv: { ios: "antenna.radiowaves.left.and.right", android: "live_tv" },
  collections: { ios: "rectangle.stack", android: "collections_bookmark" },
  music: { ios: "music.note", android: "music_note" },
  video: { ios: "video", android: "videocam" },
  folder: { ios: "folder", android: "folder" },
  /** The detail template's actions row (M11). */
  favoriteFilled: { ios: "heart.fill", android: "favorite" },
  watched: { ios: "checkmark.circle", android: "check_circle_outline" },
  watchedFilled: { ios: "checkmark.circle.fill", android: "check_circle" },
  moreCircle: { ios: "ellipsis.circle", android: "more_horiz" },
  read: { ios: "book.fill", android: "menu_book" },
  /** Your requests (M13). */
  requests: { ios: "tray", android: "inbox" },
  /** The reader's bars (M14). */
  chevronLeft: { ios: "chevron.left", android: "chevron_left" },
  chapters: { ios: "list.bullet.rectangle", android: "view_list" },
} as const;

export type TideIconName = keyof typeof ICONS;

export interface TideIconProps {
  name: TideIconName;
  /** 22–24 in bars, 12 inline (brief §5.3). */
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}

/** A decorative glyph: the control around it carries the label. */
export function TideIcon({
  name,
  size = 22,
  color = tide.text,
  style,
}: TideIconProps) {
  return (
    <SymbolView
      name={ICONS[name]}
      size={size}
      tintColor={color}
      resizeMode='scaleAspectFit'
      style={style}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    />
  );
}
