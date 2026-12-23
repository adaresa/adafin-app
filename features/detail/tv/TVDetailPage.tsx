import { LinearGradient } from "expo-linear-gradient";
import { type ReactNode, useMemo, useRef } from "react";
import { Animated, StyleSheet, useWindowDimensions, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAP_TOP, TV_SNAPS } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide, withAlpha } from "@/design/colors";
import { ProgressBar } from "@/design/components/ProgressBar";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";

/** Leaves the name of the first section on screen, and the tops of its cards. */
const HEADER_HEIGHT_RATIO = 0.82;
/** Lets "Made by" and "More like this" end the page alone, with no cast cut in half over them. */
const LAST_ROW_SPACE = scaleSize(360);
const POSTER_WIDTH = scaleSize(400);

export interface TVDetailPageProps {
  backdropUrl?: string | null;
  /** Drawn beside the text when there is no backdrop. */
  posterUrl?: string | null;
  eyebrow: string;
  title: string;
  meta: string[];
  /** Where its request stands. */
  status?: ReactNode;
  progress?: { fraction: number; line?: string };
  overview?: string | null;
  /** Why the title can't be played. */
  notice?: string;
  /** The buttons; the page's focus starts on one of them. */
  actions: ReactNode;
  /** A new key mounts the buttons again: how a page takes the focus back. */
  actionsKey?: string | number;
  /** The sections under the header. */
  children?: ReactNode;
}

/** A title's page on the TV: its picture, its words, the buttons, then the rows under them. */
export function TVDetailPage({
  backdropUrl,
  posterUrl,
  eyebrow,
  title,
  meta,
  status,
  progress,
  overview,
  notice,
  actions,
  actionsKey,
  children,
}: TVDetailPageProps) {
  const { height } = useWindowDimensions();
  const sizes = useScaledTVSizes();
  const margin = sizes.padding.horizontal;
  const scrollY = useRef(new Animated.Value(0)).current;
  const dim = useMemo(
    () =>
      scrollY.interpolate({
        inputRange: [0, height * 0.5],
        outputRange: [0, 0.88],
        extrapolate: "clamp",
      }),
    [scrollY, height],
  );

  return (
    <View style={styles.page}>
      <View style={StyleSheet.absoluteFill} pointerEvents='none'>
        {backdropUrl ? (
          <Image
            source={{ uri: backdropUrl }}
            style={StyleSheet.absoluteFill}
            contentFit='cover'
            contentPosition='top'
            transition={240}
          />
        ) : null}
        <LinearGradient
          colors={[
            withAlpha(tide.bg, 0.9),
            withAlpha(tide.bg, 0.62),
            withAlpha(tide.bg, 0),
          ]}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.sideScrim}
        />
        <LinearGradient
          colors={[withAlpha(tide.bg, 0), withAlpha(tide.bg, 0.8), tide.bg]}
          locations={[0, 0.7, 1]}
          style={styles.bottomScrim}
        />
        {/* The rows below stand on the page's colour, not on the picture. */}
        <Animated.View style={[styles.dim, { opacity: dim }]} />
      </View>

      <Animated.ScrollView
        {...TV_SNAPS}
        showsVerticalScrollIndicator={false}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { y: scrollY } } }],
          { useNativeDriver: true },
        )}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: margin,
          paddingBottom: LAST_ROW_SPACE,
        }}
      >
        <View
          style={[styles.header, { minHeight: height * HEADER_HEIGHT_RATIO }]}
        >
          <View style={styles.words}>
            <TVText variant='caption' color='accentText' style={styles.strong}>
              {eyebrow}
            </TVText>
            <TVText
              variant='display'
              numberOfLines={2}
              accessibilityRole='header'
            >
              {title}
            </TVText>
            {meta.length > 0 ? (
              <TVText color='textBody' numberOfLines={1} tabular>
                {meta.join(" · ")}
              </TVText>
            ) : null}
            {status}
            {progress ? (
              <View style={styles.progress}>
                <ProgressBar
                  fraction={progress.fraction}
                  onImage
                  style={styles.bar}
                />
                {progress.line ? (
                  <TVText variant='caption' color='text2' tabular>
                    {progress.line}
                  </TVText>
                ) : null}
              </View>
            ) : null}
            <Overview text={overview} />
            {notice ? <TVText color='text2'>{notice}</TVText> : null}
          </View>
          {!backdropUrl && posterUrl ? (
            <Image
              source={{ uri: posterUrl }}
              style={styles.poster}
              contentFit='cover'
            />
          ) : null}
        </View>
        {/* Coming back up from anywhere in a row lands on the buttons. */}
        <View {...TV_SNAP_TOP}>
          <TVFocusRow key={actionsKey} style={styles.actions}>
            {actions}
          </TVFocusRow>
        </View>
        <View style={styles.sections}>{children}</View>
      </Animated.ScrollView>
    </View>
  );
}

function Overview({ text }: { text?: string | null }) {
  const typography = useScaledTVTypography();
  if (!text) return null;
  return (
    <TVText
      color='text2'
      numberOfLines={4}
      style={{ lineHeight: Math.round(typography.body * 1.4) }}
    >
      {text}
    </TVText>
  );
}

/** The page before its title is in: the header's own lines, no spinner. */
export function TVDetailSkeleton() {
  const { height } = useWindowDimensions();
  const sizes = useScaledTVSizes();
  return (
    <View
      testID='tv-detail-skeleton'
      style={[styles.page, { paddingHorizontal: sizes.padding.horizontal }]}
      accessibilityElementsHidden
      importantForAccessibility='no-hide-descendants'
    >
      <View
        style={[styles.header, { minHeight: height * HEADER_HEIGHT_RATIO }]}
      >
        <View style={styles.words}>
          <View style={[styles.line, { width: scaleSize(160) }]} />
          <View style={[styles.line, styles.titleLine]} />
          <View style={[styles.line, { width: scaleSize(460) }]} />
          <View style={[styles.line, { width: scaleSize(820) }]} />
          <View style={[styles.line, { width: scaleSize(700) }]} />
        </View>
      </View>
      <View style={styles.actions}>
        <View style={[styles.pill, { width: scaleSize(300) }]} />
        <View style={[styles.pill, { width: scaleSize(200) }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  sideScrim: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    width: "80%",
  },
  bottomScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: "55%",
  },
  dim: { ...StyleSheet.absoluteFill, backgroundColor: tide.bg },
  header: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    paddingTop: scaleSize(140),
    // The buttons under the words belong to the same screenful.
    marginBottom: scaleSize(-104),
    paddingBottom: scaleSize(104),
  },
  words: { width: scaleSize(1000), gap: scaleSize(14) },
  strong: { fontWeight: "600" },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(20),
    paddingVertical: scaleSize(4),
  },
  bar: { width: scaleSize(420), height: scaleSize(6) },
  poster: {
    width: POSTER_WIDTH,
    aspectRatio: 2 / 3,
    borderRadius: radii.image,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleSize(20),
    paddingTop: scaleSize(32),
  },
  sections: { paddingTop: scaleSize(56), gap: scaleSize(48) },
  line: {
    height: scaleSize(28),
    borderRadius: scaleSize(8),
    backgroundColor: tide.surface2,
  },
  titleLine: { width: scaleSize(640), height: scaleSize(68) },
  pill: {
    height: scaleSize(72),
    borderRadius: radii.capsule,
    backgroundColor: tide.surface2,
  },
});
