import { useAtomValue } from "jotai";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, type ViewInstance } from "react-native";
import { TVSheetTiming } from "@/constants/TVSheet";
import type { Track } from "@/features/player/controls/types";
import useRouter from "@/hooks/useAppRouter";
import { useRemoteSubtitles } from "@/hooks/useRemoteSubtitles";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { tvSubtitleModalAtom } from "@/utils/atoms/tvSubtitleModal";
import { deferToMicrotask } from "@/utils/deferToMicrotask";
import { store } from "@/utils/store";
import { createSubmission } from "@/utils/submission";
import {
  type TVSubtitleTab,
  useTVSubtitleDownload,
} from "./useTVSubtitleDownload";

/** The TV subtitle sheet's state: tabs, entry animation, track choice, search and download. */
export function useTVSubtitleSheet() {
  const router = useRouter();
  const { t } = useTranslation();
  const modalState = useAtomValue(tvSubtitleModalAtom);

  const [activeTab, setActiveTab] = useState<TVSubtitleTab>("tracks");
  const [subtitleDelay, setSubtitleDelay] = useState(
    modalState?.subtitleDelay ?? 0,
  );
  const [selectedLanguage, setSelectedLanguage] = useState("eng");
  const [hasSearchedThisSession, setHasSearchedThisSession] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isTabContentReady, setIsTabContentReady] = useState(false);
  const firstTrackRef = useRef<ViewInstance>(null);

  const overlayOpacity = useRef(new Animated.Value(0)).current;
  const sheetTranslateY = useRef(new Animated.Value(300)).current;
  // Android TV can deliver one remote select twice in the same JS batch
  // (react-native-tvos#110/#138, see useAppRouter): the sheet closes once and
  // runs one download at a time.
  const submission = useRef(createSubmission()).current;

  const {
    hasOpenSubtitlesApiKey,
    isSearching,
    searchError,
    searchResults,
    search,
    downloadAsync,
  } = useRemoteSubtitles({
    itemId: modalState?.item?.Id ?? "",
    item: modalState?.item ?? ({} as any),
    mediaSourceId: modalState?.mediaSourceId,
  });

  const subtitleTracks = modalState?.subtitleTracks ?? [];
  const currentSubtitleIndex = modalState?.currentSubtitleIndex ?? -1;

  const initialSelectedTrackIndex = useMemo(() => {
    if (currentSubtitleIndex === -1) return 0;
    const trackIdx = subtitleTracks.findIndex(
      (t) => t.index === currentSubtitleIndex,
    );
    return trackIdx >= 0 ? trackIdx + 1 : 0;
  }, [subtitleTracks, currentSubtitleIndex]);

  // For the download's async steps
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    submission.show();
    overlayOpacity.setValue(0);
    sheetTranslateY.setValue(300);

    Animated.parallel([
      Animated.timing(overlayOpacity, {
        toValue: 1,
        duration: TVSheetTiming.fadeInMs,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
      Animated.timing(sheetTranslateY, {
        toValue: 0,
        duration: TVSheetTiming.slideInMs,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(
      () => setIsReady(true),
      TVSheetTiming.contentDelayMs,
    );
    return () => {
      clearTimeout(timer);
      isMountedRef.current = false;
      submission.dismiss();
      // So the atom retains no stale callbacks
      store.set(tvSubtitleModalAtom, null);
    };
  }, [overlayOpacity, sheetTranslateY, submission]);

  useEffect(() => {
    if (activeTab === "download" && !hasSearchedThisSession && modalState) {
      search({ language: selectedLanguage });
      setHasSearchedThisSession(true);
    }
  }, [activeTab, hasSearchedThisSession, search, selectedLanguage, modalState]);

  useEffect(() => {
    if (isReady) {
      setIsTabContentReady(false);
      const timer = setTimeout(
        () => setIsTabContentReady(true),
        TVSheetTiming.tabContentDelayMs,
      );
      return () => clearTimeout(timer);
    }
    setIsTabContentReady(false);
  }, [activeTab, isReady]);

  const close = useCallback(() => {
    store.set(tvSubtitleModalAtom, null);
    router.back();
  }, [router]);

  const handleClose = useCallback(() => {
    if (!submission.dismiss()) return;
    close();
  }, [close, submission]);

  // Back/menu closes the sheet, not the player under it
  useTVBackPress(() => {
    handleClose();
    return true;
  }, [handleClose]);

  const handleLanguageSelect = useCallback(
    (code: string) => {
      setSelectedLanguage(code);
      search({ language: code });
    },
    [search],
  );

  const handleTrackSelect = useCallback(
    (option: { setTrack?: () => void }) => {
      if (!submission.dismiss()) return;
      if (modalState?.deferApplyUntilDismissed) {
        // Player: setTrack can navigate (replacePlayer for a burn-in switch
        // while transcoding); a router.replace fired while this modal is the
        // active route targets the MODAL and is swallowed. Close FIRST, apply
        // after dismissal.
        close();
        deferToMicrotask(() => option.setTrack?.());
        return;
      }
      // Detail page: setTrack only updates state. Run it BEFORE closing so the
      // re-render happens while the modal is up; deferring it until after
      // dismissal re-renders the detail page after focus returns and yanks TV
      // focus, leaving navigation stuck. The guard is spent already, so the
      // sheet closes even when the track throws.
      try {
        option.setTrack?.();
      } finally {
        close();
      }
    },
    [close, modalState?.deferApplyUntilDismissed, submission],
  );

  const { downloadingId, handleDownload } = useTVSubtitleDownload({
    modalState,
    downloadAsync,
    submission,
    isMountedRef,
    handleClose,
    setActiveTab,
  });

  const trackOptions = useMemo(() => {
    const noneOption = {
      label: t("item_card.subtitles.none"),
      sublabel: undefined as string | undefined,
      value: -1,
      selected: currentSubtitleIndex === -1,
      setTrack: () => modalState?.onDisableSubtitles?.(),
      isLocal: false,
    };
    const options = subtitleTracks.map((track: Track) => ({
      label: track.name,
      sublabel: track.isLocal
        ? t("player.downloaded") || "Downloaded"
        : (undefined as string | undefined),
      value: track.index,
      selected: track.index === currentSubtitleIndex,
      setTrack: track.setTrack,
      isLocal: track.isLocal ?? false,
    }));
    return [noneOption, ...options];
  }, [subtitleTracks, currentSubtitleIndex, t, modalState]);

  return {
    modalState,
    activeTab,
    setActiveTab,
    isTabContentReady,
    overlayOpacity,
    sheetTranslateY,
    subtitleDelay,
    setSubtitleDelay,
    trackOptions,
    initialSelectedTrackIndex,
    firstTrackRef,
    handleTrackSelect,
    selectedLanguage,
    handleLanguageSelect,
    hasOpenSubtitlesApiKey,
    isSearching,
    searchError,
    searchResults,
    downloadingId,
    handleDownload,
  };
}

export type TVSubtitleSheet = ReturnType<typeof useTVSubtitleSheet>;
