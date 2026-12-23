import { useAtomValue } from "jotai";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVSubtitleSearch } from "@/features/player/tv/TVSubtitleSearch";
import { TVSubtitleStyle } from "@/features/player/tv/TVSubtitleStyle";
import {
  type TVSubtitleSearchRequest,
  useTVSubtitleSearch,
} from "@/features/player/tv/useTVSubtitleSearch";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { tvSubtitleModalAtom } from "@/utils/atoms/tvSubtitleModal";
import { deferToMicrotask } from "@/utils/deferToMicrotask";
import { COMMON_SUBTITLE_LANGUAGES } from "@/utils/opensubtitles/api";

function SearchPanel({ request }: { request: TVSubtitleSearchRequest }) {
  const { t } = useTranslation();
  const [choosingLanguage, setChoosingLanguage] = useState(false);
  const leaveLanguages = useCallback(() => {
    setChoosingLanguage(false);
    return choosingLanguage;
  }, [choosingLanguage]);
  const { close } = useTVPanelRoute(tvSubtitleModalAtom, leaveLanguages);
  const search = useTVSubtitleSearch(request, (show) => {
    // Showing it can replace the player's route, and a replace while the panel
    // is the active route is swallowed: close first.
    close();
    void deferToMicrotask(show);
  });
  const languageName =
    COMMON_SUBTITLE_LANGUAGES.find(({ code }) => code === search.language)
      ?.name ?? search.language;
  return (
    <TVSidePanel
      title={
        choosingLanguage ? t("player.language") : t("player.search_subtitles")
      }
      subtitle={choosingLanguage ? undefined : (request.item.Name ?? undefined)}
      width={860}
    >
      <TVSubtitleSearch
        search={search}
        languageName={languageName}
        choosingLanguage={choosingLanguage}
        setChoosingLanguage={setChoosingLanguage}
      />
    </TVSidePanel>
  );
}

function StylePanel({
  delay,
  onDelayChange,
}: {
  delay: number;
  onDelayChange?: (seconds: number) => void;
}) {
  const { t } = useTranslation();
  useTVPanelRoute(tvSubtitleModalAtom);
  return (
    <TVSidePanel title={t("player.subtitle_style")} width={860}>
      <TVSubtitleStyle delay={delay} onDelayChange={onDelayChange} />
    </TVSidePanel>
  );
}

// Spec: hooks/useTVSubtitleModal.test.tsx. It cannot sit next to this file,
// Expo Router turns everything under app/ into a route.
export default function TVSubtitleModal() {
  const state = useAtomValue(tvSubtitleModalAtom);
  if (!state) return null;
  return state.kind === "search" ? (
    <SearchPanel request={state} />
  ) : (
    <StylePanel {...state} />
  );
}
