import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { Platform } from "react-native";
import {
  buildNativePlayerConfig,
  buildNativePlayerStrings,
} from "@/features/player/buildNativePlayerConfig";
import { cachedPlayItem } from "@/features/player/cachedPlayItem";
import { clearSubtitlePrefetchCache } from "@/features/player/externalSubtitles";
import type { PlayRequest } from "@/features/player/playRequest";
import { resolveFailedPresentation } from "@/features/player/resolveFailedPresentation";
import { resolveTeardownReport } from "@/features/player/resolveTeardownReport";
import {
  dismissNativePlayer,
  isNativePlayerPresented,
  loadNativePlayerStream,
  presentNativePlayer,
  updateNativePlayerNextEpisode,
} from "@/modules/mpv-player";
import type { AdaptiveAuto } from "@/utils/adaptiveAuto";
import { bitrateLabel } from "@/utils/bitrate";
import { getAdjacentStartTicks } from "@/utils/jellyfin/getDefaultPlaySettings";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { perfStep } from "@/utils/perf/trace";
import { msToTicks } from "@/utils/time";
import {
  buildNextEpisodePayload,
  pushEpisodeList,
  pushSegments,
} from "./auxData";
import {
  buildProgressInfo,
  releaseLiveStream,
  reportPlaybackStart,
  reportPlaybackStopped,
  reportProgress,
} from "./reports";
import {
  adaptiveAutoFor,
  carryOverSession,
  createNativeSession,
  followsOffline,
  type NativePlayerCore,
  type NativeSession,
  noticeFailure,
  type SwapOverrides,
  tracksForNext,
  waitForClosingNativePlayer,
} from "./session";
import { deliverPendingSubtitles } from "./tracks";

interface BeginOptions {
  item?: BaseItemDto;
  replace: boolean;
  over?: NativeSession;
  isCurrent?: () => boolean;
  maxStreamingBitrate?: { value: number | undefined };
  adaptive?: AdaptiveAuto;
  // Asked by Auto, not the user: not worth holding a SyncPlay group.
  byAuto?: boolean;
}

const beginSession = async (
  core: NativePlayerCore,
  req: PlayRequest,
  options: BeginOptions,
): Promise<boolean> => {
  const { sessionRef, playRequestTokenRef, syncRef } = core;
  const env = core.env.current;
  const settings = core.settingsRef.current;
  if (!settings) return false;
  if (
    options.over &&
    sessionRef.current &&
    sessionRef.current !== options.over
  ) {
    return true;
  }
  core.syncBufferingReporter.reset();
  const token = ++playRequestTokenRef.current;
  const requestedOver = options.over ?? sessionRef.current;
  // Never a decline, or the caller would open the JS player under the one that won.
  const overtaken = () =>
    token !== playRequestTokenRef.current || options.isCurrent?.() === false;
  const { t } = env;

  const built = await buildNativePlayerConfig({
    api: core.apiRef.current,
    userId: core.userRef.current?.Id,
    settings,
    subtitleSizeLocked:
      core.pluginSettingsRef.current?.subtitleSize?.locked === true,
    req,
    getDownloadedItemById: env.downloads.getDownloadedItemById,
    t,
    strings: buildNativePlayerStrings(t),
    originalLabel: t("common.original_audio"),
    qualityLabel: (bitrate) => bitrateLabel(t, bitrate),
    item: options.item,
    maxStreamingBitrate: options.maxStreamingBitrate,
    // The stream on screen keeps downloading unless its cache holds it all.
    linkInUse:
      !!requestedOver && !requestedOver.offline && !requestedOver.cachedToEnd,
  }).catch((error) => {
    writeErrorLog("NativePlayer config build failed", error);
    return null;
  });
  if (!built) return overtaken();
  if (options.isCurrent?.() === false) {
    releaseLiveStream(core, built.seed);
    return true;
  }
  if (options.byAuto && syncRef.current.enabled) {
    releaseLiveStream(core, built.seed);
    options.adaptive?.swapFailed(Date.now());
    return true;
  }
  if (syncRef.current.enabled && !req.offline) {
    built.config.syncPlay = core.nativeSyncStateRef.current || undefined;
    built.config.stream.autoplay = false;
    built.config.stream.startPositionSec = built.seed.startTicks / 10_000_000;
    built.config.nextEpisode = undefined;
    built.config.ui = {
      ...built.config.ui,
      initialPlaybackSpeed: 1,
      holdToSpeedEnabled: false,
    };
  }

  const session = createNativeSession(
    built.seed,
    built.config.syncPlay?.currentPlaylistItemId,
  );
  if (overtaken()) {
    releaseLiveStream(core, session);
    return true;
  }
  session.adaptive = adaptiveAutoFor(
    built.seed,
    settings,
    options.adaptive,
    syncRef.current.enabled,
  );

  const previous = sessionRef.current;
  // A swap whose player closed meanwhile plays in a new player only after its
  // stream ended and for another item; otherwise it would reopen a closed player.
  const continuesAfterStreamEnd = (closed: NativeSession | null) =>
    closed !== null &&
    core.lastDismissalRef.current?.session === closed &&
    core.lastDismissalRef.current.reason === "playbackEnded" &&
    closed.item.Id !== session.item.Id;
  const dropSwap = () => {
    writeToLog(
      "INFO",
      "NativePlayer swap dropped: the player closed during negotiation",
    );
    releaseLiveStream(core, session);
  };
  if (options.replace && !previous && !continuesAfterStreamEnd(requestedOver)) {
    dropSwap();
    return true;
  }
  if (previous) carryOverSession(session, previous, options.replace);

  let swapIn = !!(options.replace && previous);
  try {
    if (swapIn && previous) {
      // Only now: a failed build above leaves it playing and reportable.
      await reportPlaybackStopped(core, previous);
      releaseLiveStream(core, previous);
      if (overtaken()) {
        releaseLiveStream(core, session);
        return true;
      }
      if (sessionRef.current !== previous) {
        if (!continuesAfterStreamEnd(previous)) {
          dropSwap();
          return true;
        }
        swapIn = false;
      }
    }
    if (swapIn && previous) {
      if (syncRef.current.enabled) {
        previous.isReady = false;
        previous.isBuffering = true;
        syncRef.current.notifyBuffering(true);
      }
      sessionRef.current = session;
      perfStep("player.firstFrame", "present");
      await loadNativePlayerStream(built.config);
    } else {
      await waitForClosingNativePlayer();
      if (overtaken()) {
        releaseLiveStream(core, session);
        return true;
      }
      // Before presenting: a landscape-only player over a portrait-only window crashes iOS.
      if (settings.defaultVideoOrientation !== undefined) {
        env.lockOrientation(settings.defaultVideoOrientation);
      }
      core.landscapeOnlyRef.current =
        built.config.ui?.orientationLock !== "none";
      sessionRef.current = session;
      perfStep("player.firstFrame", "present");
      await presentNativePlayer(built.config);
    }
  } catch (error) {
    if (String(error).includes("NoActivePlayerException")) {
      writeErrorLog("NativePlayer load raced dismissal", {
        replace: !!options.replace,
      });
    } else {
      writeErrorLog("NativePlayer present/load failed", error);
    }
    const outcome = resolveFailedPresentation({
      sessionIsCurrent: sessionRef.current === session,
      swapped: swapIn,
      playerPresented: isNativePlayerPresented(),
    });
    if (outcome === "restore") {
      // The old server session is closed: tear down rather than leave it half dead.
      releaseLiveStream(core, session);
      sessionRef.current = previous;
      void dismissNativePlayer();
    } else if (outcome === "player-gone") {
      // No onDismiss can be relied on here.
      releaseLiveStream(core, session);
      sessionRef.current = null;
      env.setActiveItem(null);
      env.setIsActive(false);
      env.revalidateProgressCache();
      void restoreAppOrientation(core);
    } else if (outcome === "unpresented") {
      releaseLiveStream(core, session);
      sessionRef.current = null;
      void restoreAppOrientation(core);
    }
    return outcome === "closed" || outcome === "player-gone";
  }

  if (sessionRef.current !== session) return true;
  session.committed = true;
  env.setActiveItem(session.item);
  env.setIsActive(true);
  // A stale coalesced Stop or Seek from browsing must not hit the player.
  env.clearLastMessage();
  reportPlaybackStart(core, session);
  void pushSegments(core, session);
  void pushEpisodeList(core, session, env.downloads);
  if (
    !session.offline &&
    core.apiRef.current &&
    built.seed.subtitleDelivery?.remoteUrls?.[session.currentSubtitleIndex]
  ) {
    void deliverPendingSubtitles(core, session);
  }
  // A same-item swap reloads native, dropping the next-episode payload.
  const next = core.nextItemRef.current;
  if (previous?.item.Id === session.item.Id && next?.Id) {
    void updateNativePlayerNextEpisode(
      buildNextEpisodePayload(core, session, next),
    );
  }
  return true;
};

// False when declined, for the caller to fall back to the JS player.
export const presentFromRequest = (
  core: NativePlayerCore,
  req: PlayRequest,
  options?: { isCurrent?: () => boolean },
): Promise<boolean> => {
  if (core.sessionRef.current === null) {
    clearSubtitlePrefetchCache();
    core.warmedSubtitleItemIds.clear();
  }
  return beginSession(core, req, {
    item: req.offline
      ? undefined
      : cachedPlayItem(core.env.current.queryClient, req.itemId),
    replace: core.sessionRef.current !== null,
    isCurrent: options?.isCurrent,
  });
};

export const replaceStream = (
  core: NativePlayerCore,
  session: NativeSession,
  overrides: SwapOverrides,
): Promise<boolean> =>
  beginSession(
    core,
    {
      itemId: session.item.Id!,
      audioIndex: overrides.audioIndex ?? session.currentAudioIndex,
      subtitleIndex: overrides.subtitleIndex ?? session.currentSubtitleIndex,
      mediaSourceId: session.mediaSourceId,
      bitrateValue: overrides.bitrateValue ?? session.bitrateValue,
      offline: session.offline,
      playbackPositionTicks:
        overrides.positionTicks ?? msToTicks(session.positionMs),
    },
    {
      item: session.item,
      replace: true,
      over: session,
      ...(overrides.bitrateValue === undefined && {
        maxStreamingBitrate: overrides.cap ?? {
          value: session.maxStreamingBitrate,
        },
        adaptive: session.adaptive,
      }),
      byAuto: overrides.cap !== undefined,
    },
  );

export const playAdjacentItem = async (
  core: NativePlayerCore,
  session: NativeSession,
  target: BaseItemDto,
) => {
  const settings = core.settingsRef.current;
  if (!settings || !target.Id) return;
  const offline = followsOffline(core, session, target);
  const { mediaSource, audioIndex, subtitleIndex } = tracksForNext(
    core,
    session,
    target,
  );
  const played = await beginSession(
    core,
    {
      itemId: target.Id,
      audioIndex,
      subtitleIndex,
      mediaSourceId: mediaSource?.Id ?? undefined,
      bitrateValue: session.bitrateValue,
      offline,
      playbackPositionTicks:
        getAdjacentStartTicks(
          target,
          mediaSource,
          offline,
          core.serverVersionRef.current,
        ) ?? undefined,
    },
    {
      // The adjacent-items query has no MediaSources: online refetches.
      item: offline ? target : undefined,
      replace: true,
      over: session,
    },
  );
  if (!played) noticeFailure(core, session, "adafin.player.episode_failed");
};

const restoreAppOrientation = async (core: NativePlayerCore) => {
  // iOS turns the page in time under any player but a landscape-only one.
  if (
    core.sessionRef.current === null &&
    (Platform.OS === "android" || core.landscapeOnlyRef.current)
  ) {
    core.env.current.coverUntilUpright();
  }
  // Under a landscape-only player an upright window can crash iOS, so it waits
  // for the player to be gone, however often the app is suspended meanwhile.
  // Any other player fades out over a page that is already turning upright.
  while (
    core.sessionRef.current === null &&
    core.landscapeOnlyRef.current &&
    isNativePlayerPresented() &&
    Platform.OS === "ios"
  ) {
    await waitForClosingNativePlayer();
  }
  // A play that landed meanwhile holds its own orientation lock.
  if (core.sessionRef.current === null) {
    await core.env.current.restoreOrientation();
  }
};

export const teardownSession = async (
  core: NativePlayerCore,
  session: NativeSession,
  finalPositionSec?: number,
) => {
  const env = core.env.current;
  // Before the reports: a play landing meanwhile must see no session.
  if (core.sessionRef.current === session) {
    core.sessionRef.current = null;
    env.setActiveItem(null);
    env.setIsActive(false);
  }
  // Not after the reports: a slow server would leave the app sideways.
  void restoreAppOrientation(core);
  const positionMs = resolveTeardownReport(session, finalPositionSec);
  if (positionMs !== null) {
    session.positionMs = positionMs;
    // Both queued before yielding, so a new session's start follows this stop.
    const finalProgress = reportProgress(
      core,
      session,
      buildProgressInfo(core, session),
      true,
    );
    const stopped = reportPlaybackStopped(core, session, msToTicks(positionMs));
    try {
      await finalProgress;
    } catch {}
    await stopped;
  } else {
    core.reportQueue.closeSession(session);
  }
  releaseLiveStream(core, session);
  env.revalidateProgressCache();
};
