/**
 * Resolves a Jellyfin subtitle stream to a track in the player's real track
 * list by identity, never by position (see {@link resolveSubtitleTrack}).
 */

import type {
  MediaSourceInfo,
  MediaStream,
  SubtitleDeliveryMethod,
} from "@jellyfin/sdk/lib/generated-client";
import {
  closestLanguageMatches,
  langAffinity,
  langEq,
} from "@/utils/jellyfin/languageMatch";

// Typed literals rather than the SDK enum: a runtime import of the SDK barrel
// pulls in the axios-dependent `/api` modules and breaks unit tests.
const EXTERNAL_DELIVERY = "External" as SubtitleDeliveryMethod;
const ENCODE_DELIVERY = "Encode" as SubtitleDeliveryMethod;
const HLS_DELIVERY = "Hls" as SubtitleDeliveryMethod;

export const isImageBasedSubtitle = (sub: MediaStream): boolean =>
  sub.IsTextSubtitleStream === false;

/** Burned into the video by the server; switching to or away needs a stream refresh. */
export const isBurnedInSubtitle = (sub: MediaStream): boolean =>
  sub.DeliveryMethod === ENCODE_DELIVERY;

/**
 * Delivered as a `sub-add` sidecar. Not keyed on `DeliveryUrl`: an Hls sub has
 * one too but lives in the player's track list. Keep in lockstep with the load
 * sites, which only `sub-add` `DeliveryMethod === External`.
 */
export const isExternalSubtitle = (sub: MediaStream): boolean =>
  sub.DeliveryMethod === EXTERNAL_DELIVERY ||
  (sub.DeliveryMethod == null && sub.IsExternal === true);

/**
 * The URL or path an external sub is loaded with, shared by the load site and
 * identity matching: the filename match needs the two byte-identical.
 * DeliveryUrl is server-relative unless `IsExternalUrl`; offline, or after the
 * subtitle prefetch rewrote it, it is a local path and must not be prefixed.
 */
export const getExternalSubtitleUrl = (
  sub: MediaStream,
  opts: { offline: boolean; basePath?: string | null },
): string | undefined => {
  if (!sub.DeliveryUrl) return undefined;
  if (sub.DeliveryUrl.startsWith("file://")) return sub.DeliveryUrl;
  if (opts.offline || sub.IsExternalUrl) return sub.DeliveryUrl;
  return opts.basePath ? `${opts.basePath}${sub.DeliveryUrl}` : undefined;
};

/**
 * Menu order as jellyfin-web's `itemHelper.sortTracks`: in-container before
 * external, then forced, default, `Index`. The server lists externals first;
 * this groups on `IsExternal` so the order is the same in direct play and
 * transcode. Cosmetic only: selection goes by `Index`.
 */
export const compareTracksForMenu = (a: MediaStream, b: MediaStream): number =>
  Number(a.IsExternal ?? false) - Number(b.IsExternal ?? false) ||
  Number(b.IsForced ?? false) - Number(a.IsForced ?? false) ||
  Number(b.IsDefault ?? false) - Number(a.IsDefault ?? false) ||
  // Missing Index sorts last, not as 0 where it would collide with a real one.
  (a.Index ?? Number.MAX_SAFE_INTEGER) - (b.Index ?? Number.MAX_SAFE_INTEGER);

/** A subtitle track from the player's real track list (mpv or Cast). */
export type PlayerSubtitleTrack = {
  /** Player-side id used to select the track (mpv `sid`, cast trackId). */
  id: number;
  external?: boolean;
  /** For external tracks: the URL or path it was loaded from. */
  externalFilename?: string;
  language?: string;
  title?: string;
  codec?: string;
};

export type SubtitleSelection =
  | { kind: "select"; trackId: number }
  | { kind: "disable" }
  /** Server-burned: only a stream refresh can show or hide it. */
  | { kind: "burnedIn" }
  | { kind: "notFound" };

/** Decode percent-encoding and strip `file://` for a tolerant comparison. */
const normalizeUrl = (url: string): string => {
  let u = url;
  try {
    u = decodeURIComponent(u);
  } catch {
    // not decodable — compare raw
  }
  return u.replace(/^file:\/\//, "");
};

const isDeviceFile = (filename: string | undefined): boolean =>
  !!filename && normalizeUrl(filename).startsWith("/");

const externalFilenameMatches = (
  trackFilename: string | undefined,
  expectedUrl: string | undefined,
): boolean => {
  if (!trackFilename || !expectedUrl) return false;
  const a = normalizeUrl(trackFilename);
  const b = normalizeUrl(expectedUrl);
  return a === b || a.endsWith(b) || b.endsWith(a);
};

const eq = (a?: string | null, b?: string | null): boolean =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** A player's codec name for an image track: ffmpeg's in mpv, a MIME type in ExoPlayer. */
const isImageTrackCodec = (codec: string): boolean =>
  /pgs|vobsub|dvbsub|dvd_sub|dvb_sub|xsub/i.test(codec);

/**
 * A text track's format, by the server's codec name or either player's. A codec not named here
 * stays itself, so that one the server does not know is not taken for closed captions.
 */
const textFormat = (codec: string | null | undefined): string => {
  const name = codec?.toLowerCase() ?? "";
  if (/subrip|^srt$/.test(name)) return "subrip";
  if (/ssa|^ass$/.test(name)) return "ass";
  return name.includes("vtt") ? "webvtt" : name;
};

const embeddedIdentityMatches = (
  track: PlayerSubtitleTrack,
  stream: MediaStream,
): boolean => {
  if (langEq(track.language, stream.Language)) {
    // When both carry a title it must agree; otherwise language alone is enough.
    if (track.title && stream.Title) return eq(track.title, stream.Title);
    return true;
  }
  if (!track.language || !stream.Language) return eq(track.title, stream.Title);
  return false;
};

/**
 * The player tracks that could be `stream`, narrowed to the closest language
 * tags. A track matched on title alone has no tag and stays in.
 */
const embeddedIdentityTracks = (
  tracks: PlayerSubtitleTrack[],
  stream: MediaStream,
): PlayerSubtitleTrack[] => {
  const matches = tracks.filter((t) => embeddedIdentityMatches(t, stream));
  const affinities = matches.map((t) =>
    langAffinity(t.language, stream.Language),
  );
  const best = Math.max(0, ...affinities);
  return matches.filter(
    (_, i) => affinities[i] === 0 || affinities[i] === best,
  );
};

/**
 * Resolve the player track for a Jellyfin subtitle index by identity, never by
 * position: Jellyfin lists externals first while the player lists them last,
 * and subs a library hides are gone from `MediaStreams` but still in the file.
 * Externals match on filename, embedded on language and title; each falls back
 * to its ordinal.
 */
export const resolveSubtitleTrack = (params: {
  subtitleStreams: MediaStream[] | undefined;
  jellyfinSubtitleIndex: number | undefined;
  playerTracks: PlayerSubtitleTrack[];
  getExpectedExternalUrl?: (sub: MediaStream) => string | undefined;
  /** The player gets an HLS transcode (`TranscodingUrl`), not the file itself. */
  isTranscoding: boolean;
}): SubtitleSelection => {
  const {
    jellyfinSubtitleIndex,
    playerTracks,
    getExpectedExternalUrl,
    isTranscoding,
  } = params;
  const subtitleStreams = params.subtitleStreams ?? [];

  if (jellyfinSubtitleIndex === undefined || jellyfinSubtitleIndex === -1) {
    return { kind: "disable" };
  }

  const target = subtitleStreams.find((s) => s.Index === jellyfinSubtitleIndex);
  if (!target) return { kind: "notFound" };

  if (isBurnedInSubtitle(target)) return { kind: "burnedIn" };

  // A rendition inside the stream can show up as external: only tracks known to
  // be separately loaded files, the server's or one saved on the device, are
  // left out. Several matches are for the embedded path below to settle.
  if (target.DeliveryMethod === HLS_DELIVERY) {
    const sidecarUrls = getExpectedExternalUrl
      ? subtitleStreams.filter(isExternalSubtitle).map(getExpectedExternalUrl)
      : [];
    const candidates = playerTracks.filter(
      (track) =>
        !track.external ||
        !(
          isDeviceFile(track.externalFilename) ||
          sidecarUrls.some((url) =>
            externalFilenameMatches(track.externalFilename, url),
          )
        ),
    );
    const matches = embeddedIdentityTracks(candidates, target);
    if (matches.length === 1) {
      return { kind: "select", trackId: matches[0].id };
    }
  }

  if (isExternalSubtitle(target)) {
    const playerExternals = playerTracks.filter((t) => t.external === true);

    const expectedUrl = getExpectedExternalUrl?.(target);
    const byName = playerExternals.find((t) =>
      externalFilenameMatches(t.externalFilename, expectedUrl),
    );
    if (byName) return { kind: "select", trackId: byName.id };

    // Externals are added in MediaStreams order, so the ordinal among the
    // loadable ones (those with a URL) matches the player's external list.
    const externalStreams = subtitleStreams.filter(isExternalSubtitle);
    const loadableExternals = getExpectedExternalUrl
      ? externalStreams.filter((s) => getExpectedExternalUrl(s))
      : externalStreams;
    const ordinal = loadableExternals.findIndex(
      (s) => s.Index === jellyfinSubtitleIndex,
    );
    if (ordinal >= 0 && ordinal < playerExternals.length) {
      return { kind: "select", trackId: playerExternals[ordinal].id };
    }
    return { kind: "notFound" };
  }

  // While transcoding, burned-in streams never reach the player's track list,
  // so counting them would shift every ordinal. In direct play the player reads
  // the whole file, those streams included, but not a burned-in sidecar.
  let embeddedStreams = subtitleStreams.filter(
    (s) =>
      !isExternalSubtitle(s) &&
      !(isBurnedInSubtitle(s) && (isTranscoding || s.IsExternal === true)),
  );
  let playerEmbedded = playerTracks.filter((t) => t.external !== true);

  // Text and image tracks are counted apart: a library that hides embedded
  // image subtitles drops them from MediaStreams, not from the file. Only when
  // the player names every codec, or the two sides would not count the same.
  if (playerEmbedded.every((t) => t.codec)) {
    const image = isImageBasedSubtitle(target);
    embeddedStreams = embeddedStreams.filter(
      (s) => isImageBasedSubtitle(s) === image,
    );
    playerEmbedded = playerEmbedded.filter(
      (t) => isImageTrackCodec(t.codec ?? "") === image,
    );

    // So is each text format of the file: MediaStreams can miss a track, or not
    // know its codec (ffmpeg has none for S_TEXT/WEBVTT, which ExoPlayer reads).
    // Not in a transcode, whose tracks have its format, nor for a format the
    // player does not list.
    const format = textFormat(target.Codec);
    const sameFormat = playerEmbedded.filter(
      (t) => textFormat(t.codec) === format,
    );
    if (!image && !isTranscoding && sameFormat.length > 0) {
      playerEmbedded = sameFormat;
      embeddedStreams = embeddedStreams.filter(
        (s) => textFormat(s.Codec) === format,
      );
    }
  }

  const identityMatches = embeddedIdentityTracks(playerEmbedded, target);
  if (identityMatches.length === 1) {
    return { kind: "select", trackId: identityMatches[0].id };
  }

  // Several tracks share the identity: the k-th stream of the group is the
  // k-th track (container order on both sides). The group is every stream
  // whose own closest tracks are among these, so a "por" stream does not
  // count towards the "pt-BR" tracks.
  if (identityMatches.length > 1) {
    const groupStreams = embeddedStreams.filter((s) =>
      embeddedIdentityTracks(playerEmbedded, s).some((t) =>
        identityMatches.includes(t),
      ),
    );
    const groupOrdinal = groupStreams.findIndex(
      (s) => s.Index === jellyfinSubtitleIndex,
    );
    if (groupOrdinal >= 0) {
      const idx = Math.min(groupOrdinal, identityMatches.length - 1);
      return { kind: "select", trackId: identityMatches[idx].id };
    }
  }

  const ordinal = embeddedStreams.findIndex(
    (s) => s.Index === jellyfinSubtitleIndex,
  );
  if (ordinal >= 0 && ordinal < playerEmbedded.length) {
    return { kind: "select", trackId: playerEmbedded[ordinal].id };
  }
  return { kind: "notFound" };
};

/** A track from a player's track-list API; `lang` mirrors mpv's field name. */
export type PlayerSubtitleTrackRaw = {
  id: number;
  lang?: string;
  title?: string;
  codec?: string;
  external?: boolean;
  externalFilename?: string;
};

export interface SubtitleSelectablePlayer {
  getSubtitleTracks: () => Promise<PlayerSubtitleTrackRaw[] | null | undefined>;
  setSubtitleTrack: (trackId: number) => unknown;
  disableSubtitles: () => unknown;
}

/**
 * Read the player's track list, resolve the subtitle by identity and apply it.
 * The one entry point for the controls and the player screen.
 */
export const applyMpvSubtitleSelection = async (
  player: SubtitleSelectablePlayer | null | undefined,
  params: {
    subtitleStreams: MediaStream[] | undefined;
    jellyfinSubtitleIndex: number;
    getExpectedExternalUrl?: (sub: MediaStream) => string | undefined;
    /** The player gets an HLS transcode (`TranscodingUrl`), not the file itself. */
    isTranscoding: boolean;
  },
): Promise<SubtitleSelection> => {
  if (!player) return { kind: "notFound" };

  // Called fire-and-forget, so a native rejection must not escape.
  try {
    // Skip the native track enumeration when the outcome does not need it.
    if (params.jellyfinSubtitleIndex === -1) {
      await player.disableSubtitles();
      return { kind: "disable" };
    }
    const burnTarget = params.subtitleStreams?.find(
      (s) => s.Index === params.jellyfinSubtitleIndex,
    );
    if (burnTarget && isBurnedInSubtitle(burnTarget)) {
      return { kind: "burnedIn" };
    }

    const tracks = (await player.getSubtitleTracks()) ?? [];
    const selection = resolveSubtitleTrack({
      subtitleStreams: params.subtitleStreams,
      jellyfinSubtitleIndex: params.jellyfinSubtitleIndex,
      playerTracks: tracks.map((t) => ({
        id: t.id,
        external: t.external,
        externalFilename: t.externalFilename,
        language: t.lang,
        title: t.title,
        codec: t.codec,
      })),
      getExpectedExternalUrl: params.getExpectedExternalUrl,
      isTranscoding: params.isTranscoding,
    });

    if (selection.kind === "select") {
      await player.setSubtitleTrack(selection.trackId);
    } else if (selection.kind === "disable") {
      await player.disableSubtitles();
    }
    // notFound leaves the current selection.
    return selection;
  } catch {
    return { kind: "notFound" };
  }
};

/**
 * The 1-based mpv track id of a Jellyfin audio index, or undefined. A
 * transcode carries only the selected track, so it needs no id.
 */
export const getMpvAudioId = (
  mediaSource: MediaSourceInfo | null | undefined,
  jellyfinAudioIndex: number | undefined,
  isTranscoding: boolean,
): number | undefined => {
  if (jellyfinAudioIndex === undefined) {
    return undefined;
  }

  if (isTranscoding) {
    return undefined;
  }

  // mpv numbers only the file's own tracks; no player loads an external
  // audio file, which Jellyfin lists ahead of them.
  const allAudio =
    mediaSource?.MediaStreams?.filter(
      (s) => s.Type === "Audio" && !s.IsExternal,
    ) || [];

  const position = allAudio.findIndex((a) => a.Index === jellyfinAudioIndex);
  return position >= 0 ? position + 1 : undefined;
};

/**
 * Switch audio with mpv's own track when the stream carries it, else reload:
 * a transcode carries only the encoded track, and a direct stream never an
 * external audio file.
 */
export const resolveAudioSwitch = (
  mediaSource: MediaSourceInfo | null | undefined,
  jellyfinAudioIndex: number,
): { reload: true } | { reload: false; mpvId: number } => {
  const mpvId = getMpvAudioId(
    mediaSource,
    jellyfinAudioIndex,
    Boolean(mediaSource?.TranscodingUrl),
  );
  return mpvId === undefined ? { reload: true } : { reload: false, mpvId };
};

/**
 * True when switching to this subtitle makes the server re-process the stream.
 * Mirrors the player's guards: burned-in, image-based while transcoding, and a
 * sidecar the prefetch left out (no URL). In direct play an image track needs
 * no restart.
 */
export const requiresStreamRestart = (
  sub: MediaStream,
  opts: { isTranscoding: boolean },
): boolean =>
  isBurnedInSubtitle(sub) ||
  (opts.isTranscoding && isImageBasedSubtitle(sub)) ||
  (sub.DeliveryMethod === EXTERNAL_DELIVERY && !sub.DeliveryUrl);

/**
 * A subtitle track's identity across items: Jellyfin renumbers `Index` per
 * item, and the next-episode carry-over matches by language.
 */
export type AutoSubtitleTrackIdentity = {
  language: string | null;
  isForced: boolean;
};

const subtitleTrackIdentity = (
  sub: MediaStream,
): AutoSubtitleTrackIdentity => ({
  language: sub.Language ?? null,
  isForced: sub.IsForced === true,
});

export const findSubtitleTrackIdentity = (
  subtitleStreams: MediaStream[],
  index: number,
): AutoSubtitleTrackIdentity | null => {
  const match = subtitleStreams.find((s) => s.Index === index);
  return match ? subtitleTrackIdentity(match) : null;
};

export const sameSubtitleTrack = (
  a: AutoSubtitleTrackIdentity | null,
  b: AutoSubtitleTrackIdentity | null,
): boolean => {
  if (!a || !b) return false;
  if (a.isForced !== b.isForced) return false;
  // Two unlabelled tracks are not assumed to be the same one.
  return langEq(a.language, b.language);
};

export type AutoSubtitlePick =
  | { index: number; track: AutoSubtitleTrackIdentity; reason: null }
  | { index: null; track: null; reason: "restart-required" | "none" };

/**
 * The subtitle to switch on when audio is muted: the preferred language, then
 * the playing audio's, then any non-forced track, then a forced one. Forced
 * tracks only cover foreign inserts, useless with no sound.
 */
export const pickAutoSubtitleTrack = (params: {
  subtitleStreams: MediaStream[];
  preferredLanguage?: string | null;
  audioLanguage?: string | null;
  isTranscoding: boolean;
  allowStreamRestart: boolean;
}): AutoSubtitlePick => {
  const candidates = params.subtitleStreams.filter(
    (s) => s.Type === "Subtitle" && typeof s.Index === "number",
  );
  if (candidates.length === 0)
    return { index: null, track: null, reason: "none" };

  const pool = params.allowStreamRestart
    ? candidates
    : candidates.filter(
        (s) =>
          !requiresStreamRestart(s, { isTranscoding: params.isTranscoding }),
      );
  if (pool.length === 0)
    return { index: null, track: null, reason: "restart-required" };

  const ordered = [...pool].sort(compareTracksForMenu);
  const unforced = ordered.filter((s) => !s.IsForced);
  const byLanguage = (lang: string | null | undefined) =>
    closestLanguageMatches(unforced, lang, (s) => s.Language)[0];

  const picked =
    byLanguage(params.preferredLanguage) ??
    byLanguage(params.audioLanguage) ??
    unforced[0] ??
    ordered[0];

  return {
    index: picked.Index as number,
    track: subtitleTrackIdentity(picked),
    reason: null,
  };
};
