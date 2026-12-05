import type { MediaStream } from "@jellyfin/sdk/lib/generated-client";
import { useCallback, useEffect, useRef, useState } from "react";
import { SUBTITLES_OFF } from "@/features/player/subtitleIndex";
import {
  type AutoSubtitleState,
  carryAutoSubtitleState,
  INITIAL_AUTO_SUBTITLE_STATE,
  resolveAutoSubtitleAction,
} from "@/utils/autoSubtitleOnMute";
import {
  findSubtitleTrackIdentity,
  pickAutoSubtitleTrack,
} from "@/utils/jellyfin/subtitleUtils";
import type { AutoSubtitleNoticeKind } from "../AutoSubtitleNotice";

// A dragged slider or a held key slides through zero: let the volume settle.
const MUTE_DEBOUNCE_MS = 400;

type UseAutoSubtitlesOnMuteParams = {
  enabled: boolean;
  allowStreamRestart: boolean;
  isMuted: boolean;
  tracksReady: boolean;
  isPipMode: boolean;
  itemId: string | undefined;
  currentSubtitleIndex: number;
  subtitleStreams: MediaStream[];
  isTranscoding: boolean;
  preferredLanguage: string | null | undefined;
  audioLanguage: string | null | undefined;
  onSelect: (index: number) => void;
};

/** Subtitles on while muted, off again with the sound; the policy is `resolveAutoSubtitleAction`. */
export const useAutoSubtitlesOnMute = (
  params: UseAutoSubtitlesOnMuteParams,
) => {
  const [notice, setNotice] = useState<AutoSubtitleNoticeKind | null>(null);
  const stateRef = useRef<AutoSubtitleState>(INITIAL_AUTO_SUBTITLE_STATE);
  const wasMutedRef = useRef(false);
  // A ref, so only a real mute transition restarts the debounce. Assigned after
  // commit (an abandoned render must not leak), before the debounce effect.
  const latest = useRef(params);
  useEffect(() => {
    latest.current = params;
  });

  const { itemId, enabled, tracksReady, isPipMode, isMuted } = params;

  // A new item is a fresh session, but a track we applied can arrive already
  // active with the carried-over selection: ownership carries over too.
  useEffect(() => {
    stateRef.current = carryAutoSubtitleState(stateRef.current, {
      isMuted: latest.current.isMuted,
    });
    wasMutedRef.current = false;
  }, [itemId]);

  const active = enabled && tracksReady && !isPipMode;

  useEffect(() => {
    if (!active) return;

    const timer = setTimeout(() => {
      const current = latest.current;
      const { action, state } = resolveAutoSubtitleAction({
        state: stateRef.current,
        isMuted: current.isMuted,
        wasMuted: wasMutedRef.current,
        currentSubtitleIndex: current.currentSubtitleIndex,
        currentTrack: findSubtitleTrackIdentity(
          current.subtitleStreams,
          current.currentSubtitleIndex,
        ),
        pick: () =>
          pickAutoSubtitleTrack({
            subtitleStreams: current.subtitleStreams,
            preferredLanguage: current.preferredLanguage,
            audioLanguage: current.audioLanguage,
            isTranscoding: current.isTranscoding,
            allowStreamRestart: current.allowStreamRestart,
          }),
      });

      stateRef.current = state;
      wasMutedRef.current = current.isMuted;

      if (action.kind === "apply") {
        current.onSelect(action.index);
        setNotice("enabled");
      } else if (action.kind === "revert") {
        current.onSelect(SUBTITLES_OFF);
      } else if (action.kind === "notice") {
        setNotice(action.reason);
      }
    }, MUTE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
    // currentSubtitleIndex: a manual change while muted is an override. itemId:
    // an episode change while muted moves no other input.
  }, [active, isMuted, itemId, params.currentSubtitleIndex]);

  const clearNotice = useCallback(() => setNotice(null), []);

  return { notice, clearNotice };
};
