import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { SUBTITLE_BACKGROUND_PER_SUBTITLE_MS } from "@/constants/Playback";
import { listedMediaSource } from "@/features/downloads/listedMediaSource";
import {
  buildNativePlayerStrings,
  buildTrackMenus,
} from "@/features/player/buildNativePlayerConfig";
import { fetchExternalSubtitle } from "@/features/player/externalSubtitles";
import {
  isLocalSubtitleIndex,
  localSubtitleIndex,
  SUBTITLES_OFF,
} from "@/features/player/subtitleIndex";
import type { SubtitleSearchResult } from "@/hooks/useRemoteSubtitles";
import {
  nativePlayerAddExternalSubtitle,
  nativePlayerDisableSubtitles,
  nativePlayerGetSubtitleTracks,
  nativePlayerSetAudioTrack,
  nativePlayerSetSubtitleTrack,
  nativePlayerShowNotice,
  updateNativePlayerSubtitleSearch,
  updateNativePlayerTrackMenus,
} from "@/modules/mpv-player";
import { resolveAutoSubtitleAction } from "@/utils/autoSubtitleOnMute";
import { bitrateLabel } from "@/utils/bitrate";
import { subtitleSearchErrorMessage } from "@/utils/jellyfin/subtitleSearchAccess";
import {
  applyMpvSubtitleSelection,
  findSubtitleTrackIdentity,
  getExternalSubtitleUrl,
  isImageBasedSubtitle,
  pickAutoSubtitleTrack,
  resolveAudioSwitch,
  type SubtitleSelectablePlayer,
} from "@/utils/jellyfin/subtitleUtils";
import { msToTicks } from "@/utils/time";
import {
  findSidecarTrack,
  mapSearchResults,
  type NativePlayerCore,
  type NativeSession,
  noticeFailure,
} from "./session";

const engineSubtitles: SubtitleSelectablePlayer = {
  getSubtitleTracks: nativePlayerGetSubtitleTracks,
  setSubtitleTrack: nativePlayerSetSubtitleTrack,
  disableSubtitles: nativePlayerDisableSubtitles,
};

const subtitleStreams = (session: NativeSession) =>
  session.stream.mediaSource.MediaStreams?.filter((s) => s.Type === "Subtitle");

const shownSubtitleIndex = (session: NativeSession) =>
  session.localSubtitle?.active
    ? localSubtitleIndex(0)
    : session.currentSubtitleIndex;

export const applySubtitleSelection = (
  core: NativePlayerCore,
  session: NativeSession,
  jellyfinIndex: number,
) =>
  applyMpvSubtitleSelection(engineSubtitles, {
    subtitleStreams: subtitleStreams(session),
    jellyfinSubtitleIndex: jellyfinIndex,
    getExpectedExternalUrl: (s) =>
      getExternalSubtitleUrl(s, {
        offline: session.offline,
        basePath: core.apiRef.current?.basePath,
      }),
    isTranscoding: Boolean(session.stream.mediaSource.TranscodingUrl),
  });

export const pushTrackMenus = (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  const { t } = core.env.current;
  void updateNativePlayerTrackMenus(
    buildTrackMenus({
      mediaSource: session.stream.mediaSource,
      audioIndex: session.currentAudioIndex,
      subtitleIndex: shownSubtitleIndex(session),
      offline: session.offline,
      downloadedItem: session.downloadedItem,
      offLabel: buildNativePlayerStrings(t).off ?? "None",
      originalLabel: t("common.original_audio"),
      burnedInLabel: (subtitle) =>
        t("player.menu.subtitle_burned_in", { subtitle }),
      qualityLabel: (bitrate) => bitrateLabel(t, bitrate),
      bitrateValue: session.bitrateValue,
      localSubtitle: session.localSubtitle
        ? {
            label: session.localSubtitle.label,
            selected: session.localSubtitle.active,
          }
        : undefined,
    }),
  );
};

// Before the tracks are ready, onTracksReady attaches it instead.
const settleSubtitleDelivery = async (
  core: NativePlayerCore,
  session: NativeSession,
  jellyfinIndex: number,
  fileUrl: string | null,
) => {
  if (core.sessionRef.current !== session) return;
  if (
    session.localSubtitle?.active ||
    session.currentSubtitleIndex !== jellyfinIndex
  ) {
    return;
  }
  if (fileUrl) {
    if (!session.subtitleTracksReady) return;
    await nativePlayerAddExternalSubtitle(fileUrl);
    return;
  }
  const target = session.stream.mediaSource.MediaStreams?.find(
    (s) => s.Index === jellyfinIndex,
  );
  if (target?.DeliveryMethod === "External" && !target.DeliveryUrl) {
    session.currentSubtitleIndex = SUBTITLES_OFF;
    await applySubtitleSelection(core, session, SUBTITLES_OFF);
    pushTrackMenus(core, session);
  }
};

const deliverOneSubtitle = async (
  core: NativePlayerCore,
  session: NativeSession,
  jellyfinIndex: number,
  remoteUrl: string,
  options?: { retry?: boolean },
) => {
  if (session.subtitleDeliveryInFlight.includes(jellyfinIndex)) return;
  const sub = subtitleStreams(session)?.find((s) => s.Index === jellyfinIndex);
  const api = core.apiRef.current;
  if (!sub || !api) return;
  session.subtitleDeliveryInFlight.push(jellyfinIndex);
  const attempts = options?.retry ? 2 : 1;
  const run = session.subtitleDeliveryTail.then(async () => {
    let fileUrl: string | null = null;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (core.sessionRef.current !== session) return;
      if (
        attempt > 0 &&
        (session.localSubtitle?.active ||
          session.currentSubtitleIndex !== jellyfinIndex)
      ) {
        return;
      }
      fileUrl = await fetchExternalSubtitle({
        sub,
        item: session.item,
        api,
        mediaSourceId: session.stream.mediaSource.Id,
        url: remoteUrl,
        timeoutMs: SUBTITLE_BACKGROUND_PER_SUBTITLE_MS,
      });
      if (fileUrl) break;
    }
    if (core.sessionRef.current !== session) return;
    await settleSubtitleDelivery(core, session, jellyfinIndex, fileUrl);
  });
  // A failed fetch must not wedge the queue.
  session.subtitleDeliveryTail = run.catch(() => undefined);
  try {
    await run;
  } finally {
    session.subtitleDeliveryInFlight = session.subtitleDeliveryInFlight.filter(
      (index) => index !== jellyfinIndex,
    );
  }
};

// Other planned sidecars wait for a pick, sparing server extractions during the first buffer.
export const deliverPendingSubtitles = async (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  if (core.sessionRef.current !== session) return;
  const index = session.currentSubtitleIndex;
  const remoteUrl = session.subtitleDelivery?.remoteUrls?.[index];
  if (!remoteUrl) return;
  await deliverOneSubtitle(core, session, index, remoteUrl, { retry: true });
};

export const reapplySubtitleOnTracksReady = async (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  if (session.localSubtitle?.active) {
    await applyLocalSubtitleSelection(core, session);
    return;
  }
  // A sidecar that landed before the tracks were ready is attached here.
  const index = session.currentSubtitleIndex;
  const result = await applySubtitleSelection(core, session, index);
  if (
    result.kind !== "notFound" ||
    core.sessionRef.current !== session ||
    session.localSubtitle?.active ||
    session.currentSubtitleIndex !== index
  ) {
    return;
  }
  const stream = subtitleStreams(session)?.find((s) => s.Index === index);
  if (
    stream?.DeliveryMethod === "External" &&
    stream.DeliveryUrl?.startsWith("file://")
  ) {
    await nativePlayerAddExternalSubtitle(stream.DeliveryUrl);
  }
};

const applyLocalSubtitleSelection = async (
  core: NativePlayerCore,
  session: NativeSession,
) => {
  const local = session.localSubtitle;
  if (!local) return;
  const track = await findSidecarTrack(local.path);
  if (track) {
    session.localSubtitleMisses = 0;
    await nativePlayerSetSubtitleTrack(track.id);
  } else if (core.sessionRef.current === session && session.localSubtitle) {
    // One miss is a swap's tracks arriving before the re-added sidecar; two mean it is gone.
    session.localSubtitleMisses += 1;
    if (session.localSubtitleMisses >= 2) {
      session.localSubtitle.active = false;
      pushTrackMenus(core, session);
    }
  }
};

export const handleAudioSelection = async (
  core: NativePlayerCore,
  session: NativeSession,
  jellyfinIndex: number,
  positionSec: number,
) => {
  const target = resolveAudioSwitch(session.stream.mediaSource, jellyfinIndex);
  if (target.reload) {
    // A download holds no other track: a reload opens the same file.
    if (session.offline) {
      pushTrackMenus(core, session);
      return;
    }
    const replaced = await core.replaceStream(session, {
      audioIndex: jellyfinIndex,
      positionTicks: msToTicks(positionSec * 1000),
    });
    if (!replaced) {
      noticeFailure(core, session, "adafin.player.change_failed");
    }
    return;
  }
  session.currentAudioIndex = jellyfinIndex;
  await nativePlayerSetAudioTrack(target.mpvId);
  pushTrackMenus(core, session);
};

export const handleSubtitleSelection = async (
  core: NativePlayerCore,
  session: NativeSession,
  jellyfinIndex: number,
  positionSec: number,
) => {
  const before = {
    index: session.currentSubtitleIndex,
    local: session.localSubtitle?.active === true,
  };
  // The old stream still shows the old subtitle: the menu and the reports
  // must not name the one that never came.
  const takeBack = () => {
    session.currentSubtitleIndex = before.index;
    if (session.localSubtitle) session.localSubtitle.active = before.local;
    pushTrackMenus(core, session);
  };
  const renegotiate = async () => {
    // A download has no server behind it: a reload opens the same file.
    if (session.offline) {
      takeBack();
      return;
    }
    const replaced = await core.replaceStream(session, {
      subtitleIndex: jellyfinIndex,
      positionTicks: msToTicks(positionSec * 1000),
    });
    if (replaced || core.sessionRef.current !== session) return;
    takeBack();
    noticeFailure(core, session, "adafin.player.change_failed");
  };
  if (isLocalSubtitleIndex(jellyfinIndex)) {
    if (session.localSubtitle) {
      session.localSubtitle.active = true;
      session.currentSubtitleIndex = -1;
      await applyLocalSubtitleSelection(core, session);
      pushTrackMenus(core, session);
    }
    return;
  }
  if (session.localSubtitle) session.localSubtitle.active = false;
  const subs = subtitleStreams(session);
  const isTranscoding = Boolean(session.stream.mediaSource.TranscodingUrl);
  const target = subs?.find((s) => s.Index === jellyfinIndex);
  const current = subs?.find((s) => s.Index === session.currentSubtitleIndex);
  // Burned-in subtitles are pixels: to one or away from one needs the server.
  // A download keeps the TranscodingUrl it came from.
  if (
    !session.offline &&
    isTranscoding &&
    ((target && isImageBasedSubtitle(target)) ||
      (current && isImageBasedSubtitle(current)))
  ) {
    await renegotiate();
    return;
  }

  session.currentSubtitleIndex = jellyfinIndex;
  const result = await applySubtitleSelection(core, session, jellyfinIndex);
  if (
    core.sessionRef.current !== session ||
    session.currentSubtitleIndex !== jellyfinIndex ||
    session.localSubtitle?.active
  ) {
    return;
  }
  if (result.kind !== "notFound" && result.kind !== "burnedIn") {
    pushTrackMenus(core, session);
    return;
  }
  // An undelivered sidecar: attach it if cached, let a planned fetch land
  // rather than re-buffer, else re-negotiate.
  if (
    result.kind === "notFound" &&
    !session.offline &&
    target?.DeliveryMethod === "External"
  ) {
    if (target.DeliveryUrl?.startsWith("file://")) {
      try {
        await nativePlayerAddExternalSubtitle(target.DeliveryUrl);
        if (core.sessionRef.current !== session) return;
        pushTrackMenus(core, session);
        return;
      } catch {
        target.DeliveryUrl = undefined;
      }
    }
    if (!target.DeliveryUrl) {
      const remoteUrl = session.subtitleDelivery?.remoteUrls?.[jellyfinIndex];
      if (
        remoteUrl ||
        session.subtitleDeliveryInFlight.includes(jellyfinIndex)
      ) {
        if (remoteUrl) {
          void deliverOneSubtitle(core, session, jellyfinIndex, remoteUrl);
        }
        pushTrackMenus(core, session);
        return;
      }
    }
  }
  await renegotiate();
};

export const evaluateAutoSubtitle = (
  core: NativePlayerCore,
  session: NativeSession,
  isMuted: boolean,
  positionSec: number,
) => {
  const settings = core.settingsRef.current;
  if (!settings?.subtitlesOnMute) return;
  const { t } = core.env.current;
  // A download has only what it lists, and no server to restart the stream.
  const source =
    session.offline && session.downloadedItem
      ? listedMediaSource(session.downloadedItem)
      : session.stream.mediaSource;
  const streams = source.MediaStreams ?? [];
  const subs = streams.filter((s) => s.Type === "Subtitle");
  const currentSubtitleIndex = shownSubtitleIndex(session);
  const audioStreams = streams.filter((s) => s.Type === "Audio");
  const audioLanguage = (
    audioStreams.find((s) => s.Index === session.currentAudioIndex) ??
    audioStreams.find(
      (s) => s.Index === session.stream.mediaSource.DefaultAudioStreamIndex,
    ) ??
    audioStreams.find((s) => s.IsDefault) ??
    audioStreams[0]
  )?.Language;

  const { action, state } = resolveAutoSubtitleAction({
    state: session.autoSubtitle,
    isMuted,
    wasMuted: session.autoSubtitleWasMuted,
    currentSubtitleIndex,
    currentTrack: findSubtitleTrackIdentity(subs, currentSubtitleIndex),
    pick: () =>
      pickAutoSubtitleTrack({
        subtitleStreams: subs,
        preferredLanguage:
          settings.defaultSubtitleLanguage?.ThreeLetterISOLanguageName,
        audioLanguage,
        isTranscoding: !session.offline && Boolean(source.TranscodingUrl),
        allowStreamRestart: settings.subtitlesOnMuteAllowRestart,
      }),
  });
  session.autoSubtitle = state;
  session.autoSubtitleWasMuted = isMuted;

  if (action.kind === "apply") {
    void handleSubtitleSelection(core, session, action.index, positionSec);
    void nativePlayerShowNotice(t("player.auto_subtitles_enabled"));
  } else if (action.kind === "revert") {
    void handleSubtitleSelection(core, session, SUBTITLES_OFF, positionSec);
  } else if (action.kind === "notice") {
    void nativePlayerShowNotice(
      action.reason === "restart-required"
        ? t("player.auto_subtitles_restart_required")
        : t("player.auto_subtitles_none"),
    );
  }
};

export const handleSubtitleSearch = async (
  core: NativePlayerCore,
  session: NativeSession,
  language: string,
) => {
  const token = ++session.subtitleSearchToken;
  const stale = () =>
    core.sessionRef.current !== session ||
    session.subtitleSearchToken !== token;
  try {
    const results = await core.remoteSubtitlesRef.current.searchAsync({
      language,
    });
    if (stale()) return;
    session.subtitleSearchResults = results;
    await updateNativePlayerSubtitleSearch({
      status: "results",
      results: mapSearchResults(results),
    });
  } catch (error) {
    if (stale()) return;
    void updateNativePlayerSubtitleSearch({
      status: "error",
      results: [],
      errorMessage: subtitleSearchErrorMessage(
        error,
        core.remoteSubtitlesRef.current.hasOpenSubtitlesApiKey,
        core.env.current.t,
      ),
    });
  }
};

// A server download lands next to the media and the item refreshes later.
const waitForNewServerSubtitle = async (
  core: NativePlayerCore,
  session: NativeSession,
  result: SubtitleSearchResult,
): Promise<number | undefined> => {
  const before = new Set(subtitleStreams(session)?.map((s) => s.Index));
  for (let attempt = 0; attempt < 8; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const api = core.apiRef.current;
    if (core.sessionRef.current !== session || !api) return undefined;
    const res = await getLibraryApi(api)
      .getItem({ itemId: session.item.Id!, userId: core.userRef.current?.Id })
      .catch(() => null);
    const source =
      res?.data?.MediaSources?.find((s) => s.Id === session.mediaSourceId) ??
      res?.data?.MediaSources?.[0];
    const fresh = source?.MediaStreams?.filter(
      (s) => s.Type === "Subtitle" && !before.has(s.Index),
    );
    if (fresh?.length) {
      const match =
        fresh.find((s) => s.Language === result.language) ?? fresh[0];
      return match.Index ?? undefined;
    }
  }
  return undefined;
};

const pushDownloadFailure = (session: NativeSession, message: string) => {
  void updateNativePlayerSubtitleSearch({
    status: "results",
    results: mapSearchResults(session.subtitleSearchResults ?? []),
    errorMessage: message,
  });
};

export const handleSubtitleDownload = async (
  core: NativePlayerCore,
  session: NativeSession,
  resultId: string,
) => {
  const result = session.subtitleSearchResults?.find((r) => r.id === resultId);
  if (!result) {
    void updateNativePlayerSubtitleSearch({ status: "idle", results: [] });
    return;
  }
  const { t } = core.env.current;
  const applyFailed = (target: NativeSession) =>
    pushDownloadFailure(target, t("player.subtitle_apply_failed"));
  const applied = () =>
    void updateNativePlayerSubtitleSearch({ status: "applied", results: [] });
  try {
    const downloaded =
      await core.remoteSubtitlesRef.current.downloadAsync(result);
    if (core.sessionRef.current !== session) return;
    if (downloaded.type === "server") {
      const newIndex = await waitForNewServerSubtitle(core, session, result);
      if (core.sessionRef.current !== session) return;
      if (newIndex === undefined) {
        applyFailed(session);
        return;
      }
      const replaced = await core.replaceStream(session, {
        subtitleIndex: newIndex,
        positionTicks: msToTicks(session.positionMs),
      });
      if (!replaced) {
        if (core.sessionRef.current === session) applyFailed(session);
        return;
      }
      applied();
    } else if (downloaded.type === "local" && downloaded.path) {
      let target = session;
      const current = subtitleStreams(session)?.find(
        (s) => s.Index === session.currentSubtitleIndex,
      );
      if (
        session.stream.mediaSource.TranscodingUrl &&
        current &&
        isImageBasedSubtitle(current)
      ) {
        // A burned-in subtitle would show under the sidecar.
        const replaced = await core.replaceStream(session, {
          subtitleIndex: -1,
          positionTicks: msToTicks(session.positionMs),
        });
        const fresh = core.sessionRef.current;
        if (!replaced || !fresh || fresh.item.Id !== session.item.Id) {
          if (core.sessionRef.current === session) applyFailed(session);
          return;
        }
        target = fresh;
      }
      // Verified before any state changes: native swallows mpv's sub-add errors.
      await nativePlayerAddExternalSubtitle(downloaded.path);
      const added = await findSidecarTrack(downloaded.path);
      if (core.sessionRef.current !== target) return;
      if (!added) {
        applyFailed(target);
        return;
      }
      target.localSubtitle = {
        path: downloaded.path,
        label: result.name,
        active: true,
      };
      target.localSubtitleMisses = 0;
      target.currentSubtitleIndex = -1;
      await nativePlayerSetSubtitleTrack(added.id);
      pushTrackMenus(core, target);
      applied();
    }
  } catch (error) {
    if (core.sessionRef.current !== session) return;
    pushDownloadFailure(
      session,
      error instanceof Error ? error.message : String(error),
    );
  }
};
