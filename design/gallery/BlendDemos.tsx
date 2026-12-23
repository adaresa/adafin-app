/** The gallery's samples of the featured hero and Downloads in glass. */
import type { TFunction } from "i18next";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { apiAtom } from "@/utils/atoms/api";
import type { CardModel } from "@/utils/media/cardModel";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { tide } from "../colors";
import { AmbientBackdrop } from "../components/AmbientBackdrop";
import { DownloadQueueRow } from "../components/DownloadQueueRow";
import { FeaturedHero, FeaturedHeroDots } from "../components/FeaturedHero";
import { GlassIconButton } from "../components/GlassIconButton";
import { GlassScene } from "../components/GlassScene";
import { PosterCard } from "../components/PosterCard";
import { SectionHeader } from "../components/SectionHeader";
import { StorageSummary } from "../components/StorageSummary";
import { TabHeader } from "../components/TabHeader";
import { TideText } from "../components/TideText";
import { aspect, layout } from "../space";
import { useGalleryVideo } from "./liveData";
import { SAMPLES, sampleArt } from "./sampleArt";
import { buildSamples } from "./samples";

const poster = (sample: (typeof SAMPLES)[keyof typeof SAMPLES]) => ({
  uri: sampleArt(sample, "poster"),
  aspect: aspect.poster,
  fit: "fill" as const,
});

export function HomeHeroDemo() {
  const position = useSharedValue(0);
  return (
    <View>
      <FeaturedHero
        image={poster(SAMPLES.saltwater)}
        eyebrow='New episode'
        title='Saltwater Kings'
        kind='show'
        meta='Drama · Season 2 · Episode 5 is out'
        action={{ label: "Resume · S2 · E4", icon: "play", onPress: () => {} }}
        secondaryAction={{
          icon: "add",
          accessibilityLabel: "Add to watchlist",
          onPress: () => {},
        }}
        header={
          <TabHeader
            trailing={
              <GlassIconButton
                icon='person'
                accessibilityLabel='Account'
                onPress={() => {}}
              />
            }
          />
        }
        paged
        onPress={() => {}}
      />
      <FeaturedHeroDots count={4} position={position} index={0} />
    </View>
  );
}

export function ReadHeroDemo() {
  return (
    <FeaturedHero
      safeAreaTop={false}
      height={480}
      image={poster(SAMPLES.lantern)}
      eyebrow='3 new chapters'
      title='The Ninth Lantern'
      kind='manhwa'
      meta='Chapters 88–90 · added today'
      action={{ label: "Read Chapter 88", icon: "manhwa", onPress: () => {} }}
      secondaryAction={{
        icon: "download",
        accessibilityLabel: "Download chapters 88 to 90",
        onPress: () => {},
      }}
      header={
        <TabHeader
          title='Read'
          overArtwork
          safeAreaTop={false}
          trailing={
            <>
              <GlassIconButton
                icon='add'
                accessibilityLabel='Request a series'
                onPress={() => {}}
              />
              <GlassIconButton
                icon='person'
                accessibilityLabel='Account'
                onPress={() => {}}
              />
            </>
          }
        />
      }
      onPress={() => {}}
    />
  );
}

export function GlassDownloadsDemo({ t }: { t: TFunction }) {
  const [cellular, setCellular] = useState(false);
  const { continueRow, newForYou, posterStates } = useMemo(
    () => buildSamples(t),
    [t],
  );
  const [episode, chapter] = continueRow;
  // A real still when the server has one: Android draws the sample SVGs
  // unblurred, which is not what the wash looks like.
  const api = useAtomValue(apiAtom);
  const live = useGalleryVideo().data?.resume[0];
  const backdrop =
    (live && fromJellyfin(live, { api, t })?.wide) || episode.wide;
  const saved: CardModel[] = [
    { ...newForYou[0], subtitle: "23 chapters · 412 MB" },
    { ...newForYou[1], subtitle: "3 episodes · 6.2 GB" },
    { ...posterStates[2], subtitle: "Movie · 4.1 GB" },
  ];

  return (
    <GlassScene
      style={styles.scene}
      backdrop={<AmbientBackdrop image={backdrop} />}
    >
      <View style={styles.titleRow}>
        <TideText variant='largeTitle' accessibilityRole='header'>
          Downloads
        </TideText>
        <GlassIconButton
          icon='more'
          accessibilityLabel='More'
          onPress={() => {}}
        />
      </View>
      <View style={styles.storage}>
        <StorageSummary
          used='20.6 GB'
          lines={[
            "Video 20.0 GB · Chapters 578 MB",
            "41 GB free on this phone",
          ]}
          fraction={0.33}
          accessibilityLabel='Downloads use 20.6 GB: video 20.0 GB, chapters 578 MB. 41 GB free.'
        >
          <View style={styles.setting}>
            <View style={styles.settingText}>
              <TideText variant='rowTitle'>Use cellular data</TideText>
              <TideText
                variant='caption'
                color='text2'
                style={styles.settingSub}
              >
                Episodes and chapters wait for Wi-Fi
              </TideText>
            </View>
            <Switch
              value={cellular}
              onValueChange={setCellular}
              trackColor={{ true: tide.accent, false: tide.switchOff }}
              thumbColor={tide.text}
              accessibilityLabel='Use cellular data'
            />
          </View>
        </StorageSummary>
      </View>

      <SectionHeader
        title='Downloading'
        count='4'
        actionLabel='Pause all'
        actionIcon={null}
        actionAccent
        onSeeAll={() => {}}
      />
      <DownloadQueueRow
        card={episode}
        detail='S2 · E4 · The Undertow'
        meta='1.3 of 2.1 GB'
        download={{ status: "downloading", progress: 0.64, onPress: () => {} }}
      />
      <DownloadQueueRow
        card={chapter}
        detail='Chapter 53'
        meta='12 of 61 pages'
        download={{ status: "downloading", progress: 0.2, onPress: () => {} }}
      />
      <DownloadQueueRow
        card={chapter}
        detail='Chapters 54–57'
        meta='4 queued'
        download={{ status: "queued", onPress: () => {} }}
      />
      <DownloadQueueRow
        card={episode}
        detail='S2 · E5 · Slack Tide'
        meta='Waiting for Wi-Fi'
        metaTone='waiting'
        download={{ status: "waitingForWifi", onPress: () => {} }}
      />

      <SectionHeader
        title='Ready offline'
        actionLabel='Edit'
        actionIcon={null}
        onSeeAll={() => {}}
      />
      <View style={styles.grid}>
        {saved.map((card) => (
          <PosterCard key={card.id} card={card} width={GRID_CELL} />
        ))}
      </View>
    </GlassScene>
  );
}

const GRID_CELL = 108;

const styles = StyleSheet.create({
  scene: { paddingTop: 12, paddingBottom: 12 },
  storage: { marginHorizontal: layout.screenMargin },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 12,
  },
  setting: { flexDirection: "row", alignItems: "center", gap: 12 },
  settingText: { flex: 1 },
  settingSub: { marginTop: 2 },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
    paddingHorizontal: layout.screenMargin,
  },
});
