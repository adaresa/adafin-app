/**
 * Tide's glyphs: SF Symbols on iOS, Material Symbols on Android. Every SF Symbol here exists in iOS 16 (the deployment target).
 * A `.fill` symbol draws filled on Android too (`symbolWeight`).
 */
import {
  type StyleProp,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";
import { tide } from "../colors";
import { symbolWeight } from "../symbolFill";
import { SizedSymbol } from "./SizedSymbol";

const ICONS = {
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
  settings: { ios: "gearshape", android: "settings" },
  switchAccount: { ios: "person.2", android: "switch_account" },
  sessions: { ios: "play.rectangle.on.rectangle", android: "devices" },
  watchlist: { ios: "list.star", android: "checklist" },
  signOut: {
    ios: "rectangle.portrait.and.arrow.right",
    android: "logout",
  },
  filters: { ios: "line.3.horizontal.decrease", android: "filter_list" },
  search: { ios: "magnifyingglass", android: "search" },
  liveTv: { ios: "antenna.radiowaves.left.and.right", android: "live_tv" },
  collections: { ios: "rectangle.stack", android: "collections_bookmark" },
  music: { ios: "music.note", android: "music_note" },
  video: { ios: "video", android: "videocam" },
  folder: { ios: "folder", android: "folder" },
  favoriteFilled: { ios: "heart.fill", android: "favorite" },
  watched: { ios: "checkmark.circle", android: "check_circle_outline" },
  watchedFilled: { ios: "checkmark.circle.fill", android: "check_circle" },
  moreCircle: { ios: "ellipsis.circle", android: "more_horiz" },
  read: { ios: "book.fill", android: "menu_book" },
  requests: { ios: "tray", android: "inbox" },
  chevronLeft: { ios: "chevron.left", android: "chevron_left" },
  chapters: { ios: "list.bullet.rectangle", android: "view_list" },
  back: { ios: "chevron.backward", android: "arrow_back" },
  showPassword: { ios: "eye", android: "visibility" },
  hidePassword: { ios: "eye.slash", android: "visibility_off" },
  lock: { ios: "lock", android: "lock" },
  unlock: { ios: "lock.open", android: "lock_open" },
  sleepTimer: { ios: "moon", android: "bedtime" },
  backspace: { ios: "delete.left", android: "backspace" },
  keypad: { ios: "circle.grid.3x3", android: "dialpad" },
  copy: { ios: "doc.on.doc", android: "content_copy" },
  key: { ios: "key", android: "key" },
  bolt: { ios: "bolt", android: "bolt" },
  notifications: { ios: "bell", android: "notifications" },
  hidden: { ios: "eye.slash", android: "visibility_off" },
  language: { ios: "globe", android: "language" },
  about: { ios: "info.circle", android: "info" },
  link: { ios: "link", android: "link" },
  device: { ios: "tv.and.mediabox", android: "devices" },
  advanced: { ios: "slider.horizontal.3", android: "tune" },
  chevronUpDown: { ios: "chevron.up.chevron.down", android: "unfold_more" },
  minus: { ios: "minus", android: "remove" },
  playback: { ios: "play.circle", android: "play_circle" },
  restart: { ios: "arrow.clockwise", android: "refresh" },
  // The music player's.
  shuffle: { ios: "shuffle", android: "shuffle" },
  repeat: { ios: "repeat", android: "repeat" },
  repeatOne: { ios: "repeat.1", android: "repeat_one" },
  stop: { ios: "stop.circle", android: "stop_circle" },
  // A music queue and what goes in it.
  queue: { ios: "list.triangle", android: "queue_music" },
  playNext: { ios: "text.insert", android: "playlist_play" },
  addToQueue: { ios: "text.append", android: "add_to_queue" },
  addToPlaylist: { ios: "text.badge.plus", android: "playlist_add" },
  album: { ios: "opticaldisc", android: "album" },
  reorder: { ios: "line.3.horizontal", android: "drag_handle" },
  downloaded: {
    ios: "arrow.down.circle.fill",
    android: "download_for_offline",
  },
  sort: { ios: "arrow.up.arrow.down", android: "swap_vert" },
  trash: { ios: "trash", android: "delete" },
  calendar: { ios: "calendar", android: "calendar_month" },
  // A title to request.
  trailer: { ios: "play.rectangle", android: "smart_display" },
  bell: { ios: "bell", android: "notifications" },
  bellFilled: { ios: "bell.fill", android: "notifications_active" },
  issue: { ios: "exclamationmark.bubble", android: "feedback" },
  // The video player's; music shares pause, nextItem and previousItem.
  pause: { ios: "pause.fill", android: "pause" },
  episodes: { ios: "rectangle.stack", android: "video_library" },
  subtitles: { ios: "captions.bubble", android: "subtitles" },
  nextItem: { ios: "forward.end.fill", android: "skip_next" },
  previousItem: { ios: "backward.end.fill", android: "skip_previous" },
  forward: { ios: "forward.fill", android: "fast_forward" },
  backward: { ios: "backward.fill", android: "fast_rewind" },
  pictureInPicture: { ios: "pip.enter", android: "picture_in_picture_alt" },
  playOnDevice: { ios: "tv", android: "cast" },
  rotate: { ios: "rotate.right", android: "screen_rotation" },
  zoomIn: {
    ios: "arrow.up.left.and.arrow.down.right",
    android: "open_in_full",
  },
  zoomOut: {
    ios: "arrow.down.right.and.arrow.up.left",
    android: "close_fullscreen",
  },
  brightness: { ios: "sun.max.fill", android: "light_mode" },
  volume: { ios: "speaker.wave.2.fill", android: "volume_up" },
  volumeDown: { ios: "speaker.minus.fill", android: "volume_down" },
  volumeUp: { ios: "speaker.plus.fill", android: "volume_up" },
  muted: { ios: "speaker.slash.fill", android: "volume_off" },
  remove: { ios: "minus", android: "remove" },
  info: { ios: "info.circle", android: "info" },
  warning: { ios: "exclamationmark.triangle", android: "warning" },
} as const;

export type TideIconName = keyof typeof ICONS;

export interface TideIconProps {
  name: TideIconName;
  size?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
  /** Grow with the text size, as far as the text beside it (true: no cap; a number: that multiplier). */
  scaleWithText?: boolean | number;
}

/** A decorative glyph: the control around it carries the label. */
export function TideIcon({
  name,
  size = 22,
  color = tide.text,
  style,
  scaleWithText,
}: TideIconProps) {
  const { fontScale } = useWindowDimensions();
  const scale = !scaleWithText
    ? 1
    : scaleWithText === true
      ? fontScale
      : Math.min(fontScale, scaleWithText);
  return (
    <SizedSymbol
      name={ICONS[name]}
      weight={symbolWeight(ICONS[name].ios)}
      size={size * Math.max(1, scale)}
      tintColor={color}
      style={style}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    />
  );
}
