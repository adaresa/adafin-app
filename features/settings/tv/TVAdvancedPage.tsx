import { type FC, type ReactNode, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  ScrollView,
  StyleSheet,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import {
  TVCustomHeadersSection,
  TVSectionHeader,
  TVSettingsNote,
  TVSettingsOptionButton,
  TVSettingsRow,
  TVSettingsToggle,
} from "@/components/tv";
import { TVText } from "@/components/tv/TVText";
import { TV_SNAPS } from "@/constants/TVScroll";
import { TVSheetTiming } from "@/constants/TVSheet";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import { runningUpdate } from "@/features/updates/otaUpdates";
import useRouter from "@/hooks/useAppRouter";
import { useMediaPreferences } from "@/hooks/useMediaPreferences";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import {
  getActiveVideoPlayerEngine,
  useSettings,
  VideoPlayer,
} from "@/utils/atoms/settings";
import { storage } from "@/utils/mmkv";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";
import { getVersionInfo } from "@/utils/version";
import { TVAudioSubtitleDetails } from "./TVAudioSubtitleDetails";
import { TVHomeScreenSettings } from "./TVHomeScreenSettings";
import { TVLookupSettings } from "./TVLookupSettings";
import { TVMpvSettings } from "./TVMpvSettings";
import { TVOpenSubtitlesSettings } from "./TVOpenSubtitlesSettings";
import { TVPlayerSettings } from "./TVPlayerSettings";
import { TVSecuritySettings } from "./TVSecuritySettings";
import { TVSegmentSkipSettings } from "./TVSegmentSkipSettings";
import { useTVClearCache } from "./useTVClearCache";

function PlayerPage() {
  const { settings } = useSettings();
  const engine = getActiveVideoPlayerEngine(settings);
  const isMpv = engine !== VideoPlayer.ExoPlayer;
  return (
    <>
      <TVPlayerSettings
        // ExoPlayer is opt-in on Android TV only. This reads the engine, not the renderer.
        isAndroidTv={Platform.OS === "android" && Platform.isTV}
        currentVideoPlayer={engine}
        isMpv={isMpv}
      />
      <TVSegmentSkipSettings />
      {/* mpv-only knobs; ExoPlayer derives its LoadControl itself. */}
      {isMpv ? <TVMpvSettings /> : null}
    </>
  );
}

function LanguagesPage() {
  const { settings } = useSettings();
  const media = useMediaPreferences();
  return (
    <>
      <TVAudioSubtitleDetails
        media={media}
        isMpv={getActiveVideoPlayerEngine(settings) !== VideoPlayer.ExoPlayer}
      />
      <TVOpenSubtitlesSettings />
    </>
  );
}

function ServerPage() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const { available: syncPlayAvailable } = useSyncPlay();
  const clearCache = useTVClearCache();
  return (
    <>
      <TVSecuritySettings />
      {syncPlayAvailable ? (
        <>
          <TVSectionHeader title={t("adafin.detail.menu.watch_together")} />
          <TVSettingsToggle
            label={t("syncplay.ignore_wait")}
            value={settings.syncPlayIgnoreWait}
            onToggle={(value) => updateSettings({ syncPlayIgnoreWait: value })}
          />
          <TVSettingsNote>
            {t("syncplay.ignore_wait_setting_hint")}
          </TVSettingsNote>
        </>
      ) : null}
      <TVLookupSettings />
      <TVCustomHeadersSection serverUrl={storage.getString("serverUrl")} />
      <TVSectionHeader title={t("home.settings.storage.storage_title")} />
      <TVSettingsOptionButton
        label={t("home.settings.storage.clear_all_cache")}
        onPress={clearCache}
      />
      <TVSettingsRow
        label={t("adafin.about.version")}
        value={[getVersionInfo().display, runningUpdate().id]
          .filter(Boolean)
          .join(" · ")}
      />
    </>
  );
}

/** What hardly anyone has to touch, a page for each kind. */
const PAGES: Record<string, { titleKey: string; Content: FC }> = {
  home: {
    titleKey: "home.settings.advanced.home",
    Content: TVHomeScreenSettings,
  },
  player: {
    titleKey: "home.settings.video_player.title",
    Content: PlayerPage,
  },
  languages: {
    titleKey: "home.settings.audio_subtitles.title",
    Content: LanguagesPage,
  },
  server: {
    titleKey: "home.settings.advanced.account",
    Content: ServerPage,
  },
};

/** Under Advanced in Settings: the pages, by name. */
export function TVAdvancedList() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <>
      {Object.entries(PAGES).map(([page, { titleKey }]) => (
        <TVSettingsOptionButton
          key={page}
          label={t(titleKey)}
          onPress={() =>
            router.push({
              pathname: "/(auth)/(tabs)/(tv-settings)/advanced/[page]",
              params: { page },
            })
          }
        />
      ))}
    </>
  );
}

/** One of them, on a screen of its own. */
export function TVAdvancedPage({ page }: { page: string }) {
  const { t } = useTranslation();
  const entry = PAGES[page];
  if (!entry) return <View style={styles.page} />;
  return (
    <Page title={t(entry.titleKey)}>
      <entry.Content />
    </Page>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  const { padding } = useScaledTVSizes();
  const rows = useRef<ViewInstance>(null);
  // Handed to the first row.
  useEffect(() => {
    const timer = setTimeout(
      () => requestTVFocus(rows.current),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={[styles.page, { paddingHorizontal: padding.horizontal }]}>
      <TVText variant='title' numberOfLines={2} style={styles.title}>
        {title}
      </TVText>
      <TVFocusGuideView autoFocus style={styles.rows}>
        <View ref={rows} collapsable={false} style={styles.rows}>
          <ScrollView
            {...TV_SNAPS}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.content}
          >
            {children}
          </ScrollView>
        </View>
      </TVFocusGuideView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    flexDirection: "row",
    gap: scaleSize(64),
    backgroundColor: tide.bg,
  },
  // Where Settings has its own list, so the rows stay in place.
  title: {
    width: scaleSize(480),
    paddingTop: scaleSize(96),
    paddingLeft: scaleSize(28),
  },
  rows: { flex: 1, maxWidth: scaleSize(1200) },
  content: { paddingTop: scaleSize(60), paddingBottom: scaleSize(120) },
});
