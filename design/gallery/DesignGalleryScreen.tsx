/** Every Tide component in every state, for checking on a device. Development builds only, so its labels are not translated. */
import { useAtomValue } from "jotai";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  useManhwaContext,
  useManhwaLibrary,
} from "@/features/manhwa/library/queries";
import { manhwaLimiter } from "@/features/manhwa/session/state";
import { apiAtom } from "@/utils/atoms/api";
import type { CardModel } from "@/utils/media/cardModel";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { fromManhwaResume, fromManhwaSeries } from "@/utils/media/fromManhwa";
import { tide } from "../colors";
import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { ContinueCard } from "../components/ContinueCard";
import {
  DownloadControl,
  type DownloadStatus,
} from "../components/DownloadControl";
import { EmptyState, FeedEnd, OfflineState } from "../components/EmptyState";
import { PosterCard } from "../components/PosterCard";
import { ProgressBar } from "../components/ProgressBar";
import { SectionHeader } from "../components/SectionHeader";
import { SegmentedControl } from "../components/SegmentedControl";
import { SheetHeader } from "../components/SheetHeader";
import { TextField } from "../components/TextField";
import { TideText } from "../components/TideText";
import { UnitRow, UnitSeparator } from "../components/UnitRow";
import { hairline, layout, radii } from "../space";
import { type TypeStyle, type } from "../type";
import { GlassDownloadsDemo, HomeHeroDemo, ReadHeroDemo } from "./BlendDemos";
import { useGalleryVideo } from "./liveData";
import { buildSamples } from "./samples";

const DEMO_TICK_MS = 700;

function Row({
  children,
  gap = layout.cardGap,
}: {
  children: ReactNode;
  gap?: number;
}) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, { gap }]}
    >
      {children}
    </ScrollView>
  );
}

function Note({ children }: { children: string }) {
  return (
    <TideText variant='caption' color='text3' style={styles.note}>
      {children}
    </TideText>
  );
}

const TYPE_SAMPLES: [TypeStyle, string][] = [
  ["largeTitle", "Large title 34"],
  ["detailTitle", "Detail title 28"],
  ["sectionTitle", "Section header 21"],
  ["barTitle", "Bar title 17"],
  ["body", "Body 17, the system face"],
  ["bodySmall", "Overview 15: two sailors and a drowned crown."],
  ["rowTitle", "Row title 15"],
  ["cardTitle", "Card title 14"],
  ["secondary", "Secondary 13 · 18 min left"],
  ["caption", "Caption 12.5 · Chapters 53, 54"],
  ["eyebrow", "Eyebrow · not in your library"],
];

const SWATCHES: (keyof typeof tide)[] = [
  "bg",
  "surface",
  "surface2",
  "surface3",
  "text",
  "text2",
  "text3",
  "accent",
  "accentText",
  "accentSoft",
  "positive",
  "waiting",
  "danger",
];

const DOWNLOAD_STATES: [DownloadStatus, number, string][] = [
  ["none", 0, "none"],
  ["queued", 0, "queued"],
  ["downloading", 0.62, "62%"],
  ["done", 1, "done"],
  ["waitingForWifi", 0, "Wi-Fi"],
  ["failed", 0, "failed"],
];

function LiveDownload() {
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<DownloadStatus>("none");
  useEffect(() => {
    if (status !== "downloading") return;
    const id = setInterval(() => {
      setProgress((value) => {
        if (value >= 1) {
          setStatus("done");
          return 1;
        }
        return Math.min(1, value + 0.13);
      });
    }, DEMO_TICK_MS);
    return () => clearInterval(id);
  }, [status]);
  return (
    <View style={styles.downloadCell}>
      <DownloadControl
        status={status}
        progress={progress}
        onPress={() => {
          if (status === "downloading") {
            setStatus("none");
          } else {
            setProgress(0);
            setStatus("downloading");
          }
        }}
      />
      <TideText variant='caption' color='text3'>
        tap me
      </TideText>
    </View>
  );
}

function LiveCards() {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const manhwa = useManhwaContext();
  const library = useManhwaLibrary();

  const video = useGalleryVideo();

  const manhwaOptions = {
    t,
    imageHeaders: (uri: string) => manhwa.session?.imageHeaders(uri),
    admit: (load: () => Promise<unknown>) => manhwaLimiter.run(load),
  };
  // Resume and Next Up can both hold the same episode.
  const unique = (cards: (CardModel | undefined)[]) =>
    cards.filter(
      (card, i, all): card is CardModel =>
        Boolean(card) && all.findIndex((other) => other?.id === card?.id) === i,
    );
  const continueCards: CardModel[] = unique([
    ...(video.data?.resume ?? []).map((item) => fromJellyfin(item, { api, t })),
    ...(video.data?.nextUp ?? []).map((item) =>
      fromJellyfin(item, { api, t, nextUp: true }),
    ),
    ...(library.data ?? [])
      .slice(0, 3)
      .map((series) => fromManhwaResume(series, manhwaOptions)),
  ]);
  const posters: CardModel[] = unique([
    ...(video.data?.latest ?? []).map((item) => fromJellyfin(item, { api, t })),
    ...(library.data ?? [])
      .slice(0, 6)
      .map((series) => fromManhwaSeries(series, manhwaOptions)),
  ]);

  return (
    <>
      <SectionHeader
        title='From your server'
        caption='Resume, next up, latest and the manhwa library, through the adapters'
      />
      {continueCards.length > 0 ? (
        <Row gap={layout.landscapeGap}>
          {continueCards.map((card) => (
            <ContinueCard key={`c-${card.id}`} card={card} />
          ))}
        </Row>
      ) : (
        <Note>Nothing to resume on this server.</Note>
      )}
      <View style={styles.spacer} />
      <Row>
        {posters.map((card) => (
          <PosterCard key={`p-${card.id}`} card={card} />
        ))}
      </Row>
    </>
  );
}

export function DesignGalleryScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const samples = useMemo(() => buildSamples(t), [t]);
  const [order, setOrder] = useState<"newest" | "first">("newest");
  const [filters, setFilters] = useState({ unread: true, downloaded: false });
  const [demoFraction, setDemoFraction] = useState(0.22);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={{ paddingBottom: insets.bottom + 120 }}
    >
      <HomeHeroDemo />
      <View style={styles.titleBlock}>
        <TideText variant='eyebrow' color='text3'>
          Development build only · the hero above is Home's
        </TideText>
        <TideText variant='largeTitle' accessibilityRole='header'>
          Tide
        </TideText>
      </View>

      <SectionHeader title='Continue' first />
      <Row gap={layout.landscapeGap}>
        {samples.continueRow.map((card) => (
          <ContinueCard key={card.id} card={card} />
        ))}
      </Row>
      <Note>
        Episode, chapter (cover inset on its blur), film, a chapter up next.
      </Note>

      <SectionHeader title='New for you' onSeeAll={() => {}} />
      <Row>
        {samples.newForYou.map((card) => (
          <PosterCard key={card.id} card={card} />
        ))}
      </Row>

      <SectionHeader
        title='Read hero'
        caption='Featured new chapters, from B'
      />
      <ReadHeroDemo />

      <SectionHeader
        title='Downloads in glass'
        caption="B's layout, Liquid Glass over the artwork's colour"
      />
      <GlassDownloadsDemo t={t} />

      <SectionHeader
        title='Poster states'
        count='4'
        onSeeAll={() => {}}
        compact
      />
      <Row>
        {samples.posterStates.map((card) => (
          <PosterCard key={card.id} card={card} />
        ))}
      </Row>
      <Note>
        Kind marker · in progress, downloaded · watched, downloaded · no
        artwork.
      </Note>

      <SectionHeader
        title='Season 2'
        actionLabel='Newest'
        onSeeAll={() => {}}
        caption='Episode rows: new, in progress, watched, not started'
      />
      {samples.episodes.map((unit, i) => (
        <View key={unit.id}>
          {i > 0 ? <UnitSeparator /> : null}
          <UnitRow
            unit={unit}
            download={{
              status: (["none", "downloading", "done", "queued"] as const)[i],
              progress: 0.4,
              onPress: () => {},
            }}
          />
        </View>
      ))}

      <SectionHeader
        title='Chapters'
        caption='Chapter rows: new, in progress, read, unread'
      />
      <View style={styles.inset}>
        <SegmentedControl
          accessibilityLabel='Chapter order'
          segments={[
            { value: "newest", label: "Newest" },
            { value: "first", label: "From Ch. 1" },
          ]}
          value={order}
          onChange={setOrder}
        />
      </View>
      {samples.chapters.map((unit, i) => (
        <View key={unit.id}>
          {i > 0 ? <UnitSeparator /> : null}
          <UnitRow
            unit={unit}
            download={{
              status: (["waitingForWifi", "done", "done", "failed"] as const)[
                i
              ],
              onPress: () => {},
            }}
          />
        </View>
      ))}

      <SectionHeader title='Download control' />
      <View style={styles.downloads}>
        {DOWNLOAD_STATES.map(([status, progress, label]) => (
          <View key={status} style={styles.downloadCell}>
            <DownloadControl
              status={status}
              progress={progress}
              onPress={() => {}}
            />
            <TideText variant='caption' color='text3'>
              {label}
            </TideText>
          </View>
        ))}
        <LiveDownload />
      </View>

      <SectionHeader title='Chips' />
      <Row gap={layout.chipGap}>
        <Chip
          label='Unread'
          icon='manhwa'
          selected={filters.unread}
          onPress={() => setFilters((f) => ({ ...f, unread: !f.unread }))}
        />
        <Chip
          label='Downloaded'
          icon='download'
          selected={filters.downloaded}
          onPress={() =>
            setFilters((f) => ({ ...f, downloaded: !f.downloaded }))
          }
        />
        <Chip label='Favorites' icon='favorite' onPress={() => {}} />
        <Chip label='Collections' icon='grid' onPress={() => {}} />
        <Chip label='Live TV' icon='show' onPress={() => {}} />
      </Row>

      <SectionHeader title='Buttons' />
      <View style={styles.stack}>
        <Button label='Resume · S2 · E4' icon='play' onPress={() => {}} />
        <Button
          label='Requested'
          icon='check'
          variant='quiet'
          onPress={() => {}}
        />
        <View style={styles.inline}>
          <Button
            label='Request'
            icon='add'
            variant='soft'
            onPress={() => {}}
          />
          <Button label='Edit' variant='secondary' onPress={() => {}} />
          <Button
            label='Disabled'
            variant='secondary'
            disabled
            onPress={() => {}}
          />
        </View>
      </View>

      <SectionHeader title='Text fields' />
      <View style={styles.stack}>
        <TextField label='Server address' example='your-server.com' />
        <TextField label='Password' password />
        <TextField
          label='Password'
          password
          defaultValue='secret'
          error='Invalid username or password'
        />
      </View>

      <SectionHeader title='Progress' />
      <View style={styles.stack}>
        <ProgressBar fraction={0.62} />
        <ProgressBar
          fraction={demoFraction}
          accessibilityLabel='Demo progress'
        />
        <Button
          label='Fill from the old value'
          variant='secondary'
          onPress={() =>
            setDemoFraction((value) => (value > 0.5 ? 0.22 : 0.86))
          }
        />
      </View>

      <SectionHeader title='Sheet header' />
      <View style={styles.sheet}>
        <SheetHeader
          grabber
          eyebrow='Not in your library'
          title='The Lantern Keeper'
          onClose={() => {}}
        />
      </View>

      <SectionHeader title='Empty and offline' />
      <View style={styles.box}>
        <EmptyState
          title='No downloads yet'
          message='Episodes and chapters you download appear here.'
          action={{ label: "Browse", onPress: () => {} }}
        />
      </View>
      <View style={[styles.box, styles.spacedBox]}>
        <OfflineState onOpenDownloads={() => {}} />
      </View>
      <FeedEnd />

      <LiveCards />

      <SectionHeader title='Type' />
      <View style={styles.stack}>
        {TYPE_SAMPLES.map(([variant, label]) => (
          <TideText key={variant} variant={variant}>
            {label}
          </TideText>
        ))}
        <TideText variant='secondary' color='text2' tabular>
          Tabular 1 111 · 0:48 · 49 pages
        </TideText>
        <TideText variant='caption' color='text3'>
          {`Serif family: ${String(type.largeTitle.fontFamily)}`}
        </TideText>
      </View>

      <SectionHeader title='Colour' />
      <View style={styles.swatches}>
        {SWATCHES.map((name) => (
          <View key={name} style={styles.swatchCell}>
            <View style={[styles.swatch, { backgroundColor: tide[name] }]} />
            <TideText variant='caption' color='text2' numberOfLines={1}>
              {name}
            </TideText>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  titleBlock: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 20,
    gap: 6,
  },
  row: { paddingHorizontal: layout.screenMargin },
  note: { paddingHorizontal: layout.screenMargin, marginTop: 8 },
  spacer: { height: 16 },
  inset: { paddingHorizontal: layout.screenMargin, paddingBottom: 6 },
  downloads: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: layout.screenMargin - 8,
  },
  downloadCell: { width: 64, alignItems: "center", marginBottom: 8 },
  stack: { paddingHorizontal: layout.screenMargin, gap: 12 },
  inline: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  sheet: {
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.sheet,
    borderWidth: hairline.width,
    borderColor: tide.line,
    paddingBottom: 8,
  },
  box: {
    height: 300,
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
    borderWidth: hairline.width,
    borderColor: tide.line,
  },
  spacedBox: { marginTop: 12 },
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    paddingHorizontal: layout.screenMargin,
    gap: 12,
  },
  swatchCell: { width: 68, gap: 4 },
  swatch: {
    height: 44,
    borderRadius: radii.imageSmall,
    borderWidth: hairline.width,
    borderColor: tide.outline,
  },
});
