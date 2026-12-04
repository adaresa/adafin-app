import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import {
  ADAPTIVE_STALL_CHECK_MS,
  AUTO_STREAM_CACHED_TO_END_SLACK_SECONDS,
} from "@/constants/Bitrate";
import { PROGRESS_REPORT_INTERVAL } from "@/constants/Playback";
import { applyLoadEvent } from "@/features/player/applyLoadEvent";
import { applyProgressTick } from "@/features/player/applyProgressTick";
import {
  PlaybackSpeedScope,
  updatePlaybackSpeedSettings,
} from "@/features/player/controls/utils/playback-speed-settings";
import { dispatchNativeSyncPlayAction } from "@/features/player/syncPlay";
import {
  addNativePlayerListener,
  dismissNativePlayer,
  nativePlayerAddExternalSubtitle,
  nativePlayerSetSpeed,
  nativePlayerShowNotice,
} from "@/modules/mpv-player";
import { OrientationLock } from "@/packages/expo-screen-orientation";
import type { AdaptiveAction } from "@/utils/adaptiveAuto";
import { INITIAL_AUTO_SUBTITLE_STATE } from "@/utils/autoSubtitleOnMute";
import { fromNativeQualityIndex } from "@/utils/bitrate";
import { autoBitrateOptions } from "@/utils/jellyfin/autoBitrateOptions";
import { detectBitrate, keepPlaybackRate } from "@/utils/jellyfin/bitrateTest";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { perfPlayerProgress } from "@/utils/perf/player";
import { perfStep } from "@/utils/perf/trace";
import {
  recordStillWatchingAutoplay,
  resetStillWatchingSession,
  revertStillWatchingAutoplay,
} from "@/utils/stillWatching";
import { msToTicks } from "@/utils/time";
import { playAdjacentItem, teardownSession } from "./lifecycle";
import { buildProgressInfo, reportProgress } from "./reports";
import {
  type NativePlayerCore,
  type NativeSession,
  rememberSeriesSelection,
} from "./session";
import {
  evaluateAutoSubtitle,
  handleAudioSelection,
  handleSubtitleDownload,
  handleSubtitleSearch,
  handleSubtitleSelection,
  pushTrackMenus,
  reapplySubtitleOnTracksReady,
} from "./tracks";

/** Does what Auto asked of the session still on screen. */
const adapt = (
  core: NativePlayerCore,
  session: NativeSession,
  action: AdaptiveAction | null,
) => {
  const api = core.apiRef.current;
  if (!action || !api || core.sessionRef.current !== session) return;
  // In a SyncPlay group a swap holds every member.
  if (core.syncRef.current.enabled) {
    session.adaptive = undefined;
    return;
  }
  const options = autoBitrateOptions(core.settingsRef.current);
  if (action.kind === "probe") {
    // A measure ending after a same-quality swap is the new stream's to take.
    const settle = (bitrate: number | undefined) => {
      if (!core.aliveRef.current || core.sessionRef.current !== session) return;
      adapt(
        core,
        session,
        session.adaptive?.probeResult(Date.now(), bitrate) ?? null,
      );
    };
    detectBitrate(api, true, options).then(settle, () => settle(undefined));
    return;
  }
  writeToLog(
    "INFO",
    `Auto quality stepped ${action.kind === "stepDown" ? "down" : "up"}`,
    action.kind === "stepDown"
      ? {
          from: session.maxStreamingBitrate,
          to: action.cap,
          linkCarried: action.throughput,
        }
      : {
          from: session.maxStreamingBitrate,
          to: action.cap,
          measured: action.measured,
        },
  );
  const controller = session.adaptive;
  void core
    .replaceStream(session, { cap: { value: action.cap } })
    .then((replaced) => {
      if (!replaced) {
        session.adaptive?.swapFailed(Date.now());
        return;
      }
      // A dropped swap resolves true too: only the stream now on screen says it happened.
      const playing = core.sessionRef.current;
      if (
        action.kind !== "stepDown" ||
        !controller ||
        !playing ||
        playing === session ||
        playing.adaptive !== controller
      ) {
        return;
      }
      // The next playback on this network starts at this share of the link.
      keepPlaybackRate(api, action.cap / options.ratio);
    });
};

/** A stall sends no event while it lasts, so Auto polls it. */
const watchStall = (core: NativePlayerCore, session: NativeSession) => {
  if (session.stallWatch) return;
  session.stallWatch = setInterval(() => {
    if (
      core.sessionRef.current !== session ||
      !session.isBuffering ||
      !session.adaptive
    ) {
      clearInterval(session.stallWatch);
      session.stallWatch = undefined;
      return;
    }
    adapt(core, session, session.adaptive.check(Date.now()));
  }, ADAPTIVE_STALL_CHECK_MS);
};

/** The current session, unless the outgoing stream of a swap sent the event. */
const loaded = (core: NativePlayerCore) => {
  const session = core.sessionRef.current;
  return session && !session.awaitingLoad ? session : null;
};

const reportNow = (core: NativePlayerCore, session: NativeSession) =>
  void reportProgress(core, session, buildProgressInfo(core, session)).catch(
    () => {},
  );

const onNextEpisodeRequested = (
  core: NativePlayerCore,
  session: NativeSession,
  reason: string,
) => {
  if (core.syncRef.current.enabled) {
    void core.syncRef.current.requestNext().catch(() => {});
    return;
  }
  const next = core.nextItemRef.current;
  if (!next) {
    void dismissNativePlayer();
    return;
  }
  const isAutoplay = reason === "countdown";
  if (isAutoplay) {
    // A countdown fired twice before the swap lands is one autoplay.
    if (core.countdownAdvanced.has(session)) return;
    core.countdownAdvanced.add(session);
    if (!(core.settingsRef.current?.autoPlayNextEpisode ?? false)) {
      void dismissNativePlayer();
      return;
    }
    recordStillWatchingAutoplay();
  } else {
    resetStillWatchingSession();
  }
  // Counted before the swap, taken back when it does not take.
  const onSwapSettled = () => {
    if (core.sessionRef.current !== session) return;
    core.countdownAdvanced.delete(session);
    if (isAutoplay) revertStillWatchingAutoplay();
  };
  playAdjacentItem(core, session, next).then(onSwapSettled, (error) => {
    writeErrorLog("NativePlayer next episode swap failed", error);
    onSwapSettled();
  });
};

const onEpisodeSelected = async (
  core: NativePlayerCore,
  session: NativeSession,
  itemId: string,
) => {
  let target: BaseItemDto | undefined;
  if (session.offline) {
    target = core.env.current.downloads.getDownloadedItemById(itemId)?.item as
      | BaseItemDto
      | undefined;
  } else if (core.apiRef.current) {
    const res = await getLibraryApi(core.apiRef.current)
      .getItem({ itemId, userId: core.userRef.current?.Id })
      .catch(() => null);
    target = res?.data;
  }
  if (!target) return;
  resetStillWatchingSession();
  await playAdjacentItem(core, session, target);
};

/** Subscribes to the native player's events; returns the unsubscribe. */
export const subscribeNativePlayerEvents = (core: NativePlayerCore) => {
  const { sessionRef, syncRef } = core;
  const subscriptions = [
    addNativePlayerListener("onSyncPlayAction", (payload) => {
      const session = sessionRef.current;
      if (payload.action === "ended") {
        if (
          !session?.isReady ||
          session.awaitingLoad ||
          session.syncPlaylistItemId !== syncRef.current.currentPlaylistItemId
        )
          return;
        payload = { ...payload, playlistItemId: session.syncPlaylistItemId };
      }
      void dispatchNativeSyncPlayAction(syncRef.current, payload).catch(() => {
        if (syncRef.current.error)
          void nativePlayerShowNotice(syncRef.current.error);
      });
    }),

    addNativePlayerListener("onLoad", (payload) => {
      const session = sessionRef.current;
      if (!session) return;
      // A swap's outgoing stream can load late; its events must not land here.
      if (!applyLoadEvent(session, payload)) {
        // No URLs: they carry the access token.
        writeToLog(
          "INFO",
          "NativePlayer ignored a load event for another stream",
        );
        return;
      }
      perfStep("player.firstFrame", "load");
      if (session.localSubtitle?.active) {
        // loadfile dropped the sidecar: re-add it and its menu row.
        void nativePlayerAddExternalSubtitle(session.localSubtitle.path);
        pushTrackMenus(core, session);
      }
    }),

    addNativePlayerListener("onProgress", (payload) => {
      const session = loaded(core);
      if (!session) return;
      if (!payload.trackingOnly) perfPlayerProgress(payload.position);
      // A seek's own tick carries its target, not what the cache holds.
      if (!payload.trackingOnly && payload.duration > 0) {
        session.cachedToEnd =
          payload.position + payload.cacheSeconds >=
          payload.duration - AUTO_STREAM_CACHED_TO_END_SLACK_SECONDS;
      }
      const due = applyProgressTick(
        session,
        payload,
        Date.now(),
        PROGRESS_REPORT_INTERVAL,
      );
      const info = due ? buildProgressInfo(core, session) : null;
      if (syncRef.current.enabled && !payload.trackingOnly) {
        syncRef.current.notifyProgress();
      }
      if (info) void reportProgress(core, session, info).catch(() => {});
      const { adaptive } = session;
      if (!adaptive) return;
      const now = Date.now();
      if (payload.trackingOnly || payload.didSeek) {
        adaptive.seeked(now);
      } else {
        adapt(
          core,
          session,
          adaptive.tick({
            now,
            position: payload.position,
            duration: payload.duration,
            cacheSeconds: payload.cacheSeconds,
          }),
        );
      }
    }),

    addNativePlayerListener("onPlaybackStateChange", (payload) => {
      const session = loaded(core);
      if (!session) return;
      if (typeof payload.isReadyToSeek === "boolean") {
        session.isReady = payload.isReadyToSeek;
      }
      if (typeof payload.isLoading === "boolean") {
        if (!payload.isLoading) perfStep("player.firstFrame", "fileLoaded");
        session.isBuffering = payload.isLoading;
        if (syncRef.current.enabled)
          core.env.current.syncBufferingReporter.update(
            payload.isLoading,
            session.isReady,
          );
      }
      if (session.adaptive) {
        const playing =
          payload.isPlaying ??
          (payload.isPaused === undefined
            ? session.isPlaying
            : !payload.isPaused);
        adapt(
          core,
          session,
          session.adaptive.state(Date.now(), playing, session.isBuffering),
        );
        if (playing && session.isBuffering) watchStall(core, session);
      }
      if (payload.isReadyToSeek === true && syncRef.current.enabled) {
        syncRef.current.notifyReady();
      }
      if (payload.isPlaying === undefined && payload.isPaused === undefined) {
        return;
      }
      const nowPlaying = payload.isPlaying ?? !payload.isPaused;
      const changed = session.isPlaying !== nowPlaying;
      session.isPlaying = nowPlaying;
      if (nowPlaying) session.hasPlaybackStarted = true;
      // Pause and resume report at once.
      if (changed && session.hasPlaybackStarted && !session.reportedStopKey) {
        reportNow(core, session);
      }
    }),

    addNativePlayerListener("onTracksReady", () => {
      const session = loaded(core);
      if (!session) return;
      session.subtitleTracksReady = true;
      // Fires again after each sidecar add; re-applying is idempotent.
      void reapplySubtitleOnTracksReady(core, session);
      // The mute policy waits for the tracks, or its pick would resolve to
      // notFound and re-negotiate for nothing.
      evaluateAutoSubtitle(
        core,
        session,
        session.isMuted,
        session.positionMs / 1000,
      );
    }),

    // No awaitingLoad gate on the sheet's requests: they come from taps, and
    // dropping them would leave the sheet spinning.
    addNativePlayerListener("onSubtitleSearchRequested", (payload) => {
      const session = sessionRef.current;
      if (session) void handleSubtitleSearch(core, session, payload.language);
    }),

    addNativePlayerListener("onSubtitleDownloadRequested", (payload) => {
      const session = sessionRef.current;
      if (session) void handleSubtitleDownload(core, session, payload.resultId);
    }),

    addNativePlayerListener("onTrackSelectionRequested", (payload) => {
      const session = loaded(core);
      if (!session) return;
      const { jellyfinIndex, positionSec } = payload;
      if (payload.kind === "audio") {
        rememberSeriesSelection(
          session,
          "audio",
          jellyfinIndex,
          core.settingsRef.current,
        );
        void handleAudioSelection(core, session, jellyfinIndex, positionSec);
        return;
      }
      // A manual pick takes the subtitle back from the mute automation, if
      // it ever held one.
      if (
        session.autoSubtitle.appliedIndex !== null ||
        session.autoSubtitle.carriedTrack !== null
      ) {
        session.autoSubtitle = {
          ...INITIAL_AUTO_SUBTITLE_STATE,
          released: true,
        };
      }
      rememberSeriesSelection(
        session,
        "subtitle",
        jellyfinIndex,
        core.settingsRef.current,
      );
      void handleSubtitleSelection(core, session, jellyfinIndex, positionSec);
    }),

    addNativePlayerListener("onMuteStateChanged", (payload) => {
      const session = loaded(core);
      if (!session) return;
      session.isMuted = payload.muted;
      evaluateAutoSubtitle(core, session, payload.muted, payload.positionSec);
    }),

    // The outgoing stream can reach its end during a swap: the gate keeps it
    // from advancing twice.
    addNativePlayerListener("onNextEpisodeRequested", (payload) => {
      const session = loaded(core);
      if (!session) return;
      session.positionMs = payload.positionSec * 1000;
      onNextEpisodeRequested(core, session, payload.reason);
    }),

    addNativePlayerListener("onPreviousEpisodeRequested", (payload) => {
      const session = loaded(core);
      if (!session) return;
      session.positionMs = payload.positionSec * 1000;
      if (syncRef.current.enabled) {
        void syncRef.current.requestPrevious().catch(() => {});
        return;
      }
      const previous = core.previousItemRef.current;
      if (!previous) return;
      resetStillWatchingSession();
      void playAdjacentItem(core, session, previous);
    }),

    addNativePlayerListener("onEpisodeSelected", (payload) => {
      const session = loaded(core);
      if (!session || !payload.itemId) return;
      session.positionMs = payload.positionSec * 1000;
      if (syncRef.current.enabled) {
        void syncRef.current.playItems([payload.itemId], 0, 0).catch(() => {});
        return;
      }
      void onEpisodeSelected(core, session, payload.itemId);
    }),

    addNativePlayerListener("onQualitySelected", (payload) => {
      const session = loaded(core);
      if (!session || session.offline) return;
      const requested = fromNativeQualityIndex(payload.bitrateValue);
      if (requested === session.bitrateValue) return;
      // The user's pick goes first: no adapting while it is asked for.
      const { adaptive } = session;
      session.adaptive = undefined;
      void core
        .replaceStream(session, {
          bitrateValue: requested,
          positionTicks: msToTicks(payload.positionSec * 1000),
        })
        .then((replaced) => {
          if (replaced || sessionRef.current !== session) return;
          session.adaptive = adaptive;
          adaptive?.swapFailed(Date.now());
        });
    }),

    addNativePlayerListener("onSubtitleScaleChange", (payload) => {
      // A global setting; native already applied it.
      if (sessionRef.current) {
        core.env.current.updateSettings({ subtitleSize: payload.scale });
      }
    }),

    addNativePlayerListener("onOrientationChangeRequested", (payload) => {
      if (!sessionRef.current) return;
      // The rotate button: a window-level lock from the landscape-on-open
      // setting outvotes the player's own mask, so it is re-locked.
      void core.env.current.lockOrientation(
        payload.orientation === "portrait"
          ? OrientationLock.PORTRAIT_UP
          : OrientationLock.LANDSCAPE,
      );
    }),

    addNativePlayerListener("onSpeedChange", (payload) => {
      const session = loaded(core);
      const settings = core.settingsRef.current;
      if (!session || !settings) return;
      if (syncRef.current.enabled) {
        void nativePlayerSetSpeed(1);
        return;
      }
      // Saved as the JS player's plain speed rows are, so the next load agrees.
      updatePlaybackSpeedSettings(
        payload.speed,
        PlaybackSpeedScope.All,
        session.item,
        settings,
        core.env.current.updateSettings,
      );
    }),

    addNativePlayerListener("onPictureInPictureChange", (payload) => {
      core.nativePipRef.current = payload.isActive;
    }),

    addNativePlayerListener("onError", (payload) => {
      writeErrorLog("NativePlayer playback error", payload.error);
    }),

    addNativePlayerListener("onPlaybackEnded", (payload) => {
      // The gate keeps a swap's outgoing end from moving the tracked
      // position a teardown may still need.
      const session = loaded(core);
      if (!session) return;
      session.positionMs = payload.positionSec * 1000;
      session.cachedToEnd = true;
      if (
        syncRef.current.enabled &&
        session.isReady &&
        session.syncPlaylistItemId === syncRef.current.currentPlaylistItemId
      )
        syncRef.current.notifyEnded(session.syncPlaylistItemId);
    }),

    addNativePlayerListener("onDismiss", (payload) => {
      core.env.current.syncBufferingReporter.reset();
      const session = sessionRef.current;
      if (!session) return;
      core.nativePipRef.current = false;
      core.lastDismissalRef.current = { session, reason: payload.reason };
      // Closing the player is not leaving the group: only Leave is.
      if (syncRef.current.enabled && payload.reason !== "programmatic")
        void syncRef.current.stopWatching().catch(() => {});
      void teardownSession(core, session, payload.positionSec);
    }),
  ];

  return () => {
    for (const subscription of subscriptions) subscription?.remove();
    const session = sessionRef.current;
    if (session?.stallWatch) {
      clearInterval(session.stallWatch);
      session.stallWatch = undefined;
    }
  };
};
