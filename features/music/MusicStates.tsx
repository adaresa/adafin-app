import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  MUSIC_COVER_WIDTH,
  MUSIC_ROW_ARTWORK,
  MUSIC_TRACK_ARTWORK,
} from "@/constants/Music";
import { tide } from "@/design/colors";
import {
  EmptyState,
  type EmptyStateProps,
} from "@/design/components/EmptyState";
import { layout, radii, sizes } from "@/design/space";
import { useDetailCoverSize } from "./MusicDetailHero";

const hidden = {
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
} as const;

/** In place of a music page: nothing in it, or it could not be loaded. */
export function MusicMessage(props: EmptyStateProps) {
  return (
    <View style={styles.message}>
      <EmptyState {...props} />
    </View>
  );
}

/** The page could not be loaded: says so, with the way to try again. */
export function MusicLoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <MusicMessage
      title={t("music.load_failed")}
      message={t("music.load_failed_message")}
      action={{ label: t("home.retry"), onPress: onRetry }}
    />
  );
}

/** A list of rows while it loads. */
export function MusicRowsSkeleton({
  rows = 9,
  image = MUSIC_ROW_ARTWORK,
  round,
}: {
  rows?: number;
  image?: number;
  round?: boolean;
}) {
  return (
    <View {...hidden} style={styles.rows}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={styles.row}>
          <View
            style={[
              styles.block,
              {
                width: image,
                height: image,
                borderRadius: round ? image / 2 : radii.imageSmall,
              },
            ]}
          />
          <View style={styles.lines}>
            <View
              style={[styles.line, { width: `${64 - (index % 3) * 12}%` }]}
            />
            <View
              style={[styles.line, { width: `${34 + (index % 2) * 8}%` }]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/** The albums grid while it loads. */
export function MusicGridSkeleton({
  columns,
  width,
}: {
  columns: number;
  width: number;
}) {
  return (
    <View {...hidden} style={styles.grid}>
      {Array.from({ length: columns * 4 }, (_, index) => (
        <View key={index} style={{ width }}>
          <View style={[styles.block, { height: width }]} />
          <View style={[styles.line, styles.gridLine, { width: "70%" }]} />
        </View>
      ))}
    </View>
  );
}

/** For you while it loads: a shelf of covers over a list. */
export function MusicHomeSkeleton() {
  return (
    <View {...hidden}>
      <View style={[styles.line, styles.heading]} />
      <View style={styles.shelf}>
        {Array.from({ length: 4 }, (_, index) => (
          <View key={index} style={[styles.block, styles.shelfCover]} />
        ))}
      </View>
      <View style={[styles.line, styles.heading]} />
      <MusicRowsSkeleton rows={5} image={MUSIC_TRACK_ARTWORK} />
    </View>
  );
}

/** An album or playlist while it loads. */
export function MusicDetailSkeleton() {
  const insets = useSafeAreaInsets();
  const size = useDetailCoverSize();
  return (
    <View {...hidden} style={[styles.page, { paddingTop: insets.top + 56 }]}>
      <View style={styles.identity}>
        <View
          style={[
            styles.block,
            { width: size, height: size, borderRadius: radii.group },
          ]}
        />
        <View style={[styles.line, styles.title]} />
        <View style={[styles.line, { width: 120 }]} />
        <View style={styles.buttons}>
          <View style={[styles.block, styles.button]} />
          <View style={[styles.block, styles.button]} />
        </View>
      </View>
      <MusicRowsSkeleton rows={6} image={MUSIC_TRACK_ARTWORK} />
    </View>
  );
}

/** An artist's page while it loads: the picture runs to the edges. */
export function MusicArtistSkeleton() {
  const { width } = useWindowDimensions();
  return (
    <View {...hidden} style={styles.page}>
      <View
        style={[
          styles.block,
          { height: Math.min(width, 380), borderRadius: 0 },
        ]}
      />
      <View style={styles.buttonsAlone}>
        <View style={[styles.block, styles.button]} />
        <View style={[styles.block, styles.button]} />
      </View>
      <MusicRowsSkeleton rows={6} image={MUSIC_TRACK_ARTWORK} />
    </View>
  );
}

/** What a library tab shows while it can't ask the server yet, or null once it can. */
export function musicLibraryGate(
  ready: boolean,
  libraryId: string | undefined,
  t: TFunction,
) {
  if (!ready) return <View style={styles.page} />;
  if (!libraryId) return <MusicMessage title={t("music.missing_library_id")} />;
  return null;
}

const styles = StyleSheet.create({
  message: {
    flex: 1,
    justifyContent: "center",
    backgroundColor: tide.bg,
  },
  page: { flex: 1, backgroundColor: tide.bg },
  block: { backgroundColor: tide.surface, borderRadius: radii.image },
  line: { height: 11, borderRadius: 5, backgroundColor: tide.surface },
  rows: { paddingHorizontal: layout.screenMargin },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingVertical: 8,
  },
  lines: { flex: 1, gap: 8 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: layout.landscapeGap,
    rowGap: 20,
    paddingHorizontal: layout.screenMargin,
  },
  gridLine: { marginTop: 10 },
  heading: {
    width: 150,
    height: 18,
    marginTop: layout.sectionGapAbove,
    marginBottom: layout.sectionGapBelow + 4,
    marginHorizontal: layout.screenMargin,
  },
  shelf: {
    flexDirection: "row",
    gap: layout.landscapeGap,
    paddingLeft: layout.screenMargin,
    overflow: "hidden",
  },
  shelfCover: { width: MUSIC_COVER_WIDTH, height: MUSIC_COVER_WIDTH },
  identity: { alignItems: "center", gap: 14, paddingBottom: 14 },
  title: { width: 220, height: 22, marginTop: 24 },
  buttons: {
    flexDirection: "row",
    gap: 10,
    alignSelf: "stretch",
    paddingHorizontal: layout.screenMargin,
    marginTop: 6,
  },
  buttonsAlone: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: layout.screenMargin,
    paddingVertical: 20,
  },
  button: { flex: 1, height: sizes.buttonHeight, borderRadius: radii.capsule },
});
