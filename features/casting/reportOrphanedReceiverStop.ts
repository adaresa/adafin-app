import type { Api } from "@jellyfin/sdk";
import type { SessionInfoDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import {
  JELLYFIN_RECEIVER_CLIENT,
  RECEIVER_LIVENESS_WINDOW_MS,
  RECEIVER_SESSION_WINDOW_SECONDS,
  RECEIVER_STOP_GRACE_MS,
} from "@/constants/Cast";
import { getJellyfinHeaders } from "@/utils/customHeaders";
import { msToTicks } from "@/utils/time";

/**
 * The receiver reports its stop only when media finishes; ending the session
 * from the phone closes it first. So the phone reports the stop on its behalf
 * if the server still has it playing.
 */

export interface EndedReceiverSession {
  api: Api;
  userId: string;
  deviceName: string;
  /** False on a connection loss, where the TV may still be playing. */
  receiverClosed: boolean;
  /** Only this playback is stopped: anything else was started after this session. */
  itemId: string;
  playSessionId?: string;
  signal?: AbortSignal;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

const findPlayingReceiverSession = async ({
  api,
  userId,
  deviceName,
  itemId,
  signal,
}: EndedReceiverSession): Promise<SessionInfoDto | undefined> => {
  const { data } = await getSessionApi(api).getSessions(
    { activeWithinSeconds: RECEIVER_SESSION_WINDOW_SECONDS },
    { signal },
  );

  // Admins get every user's sessions, and two TVs can share a name.
  return data.find(
    (session) =>
      session.Client === JELLYFIN_RECEIVER_CLIENT &&
      session.UserId === userId &&
      session.DeviceName === deviceName &&
      session.NowPlayingItem?.Id === itemId,
  );
};

const findOrphanedReceiverSession = async (
  ended: EndedReceiverSession,
): Promise<SessionInfoDto | undefined> => {
  // No timers here: Android does not fire them in the background, where the
  // user usually is right after stopping a cast.
  if (ended.receiverClosed) return findPlayingReceiverSession(ended);

  await sleep(RECEIVER_STOP_GRACE_MS, ended.signal);
  if (ended.signal?.aborted) return undefined;
  const before = await findPlayingReceiverSession(ended);
  if (!before) return undefined;

  // A paused receiver stops checking in alive or not: leave it to the server's idle check.
  if (before.PlayState?.IsPaused || !before.LastPlaybackCheckIn) {
    return undefined;
  }

  await sleep(RECEIVER_LIVENESS_WINDOW_MS, ended.signal);
  if (ended.signal?.aborted) return undefined;
  const after = await findPlayingReceiverSession(ended);
  const stillCheckingIn =
    !after ||
    after.Id !== before.Id ||
    after.LastPlaybackCheckIn !== before.LastPlaybackCheckIn;

  return stillCheckingIn ? undefined : after;
};

/**
 * The server runs a playing session's position on between reports, and
 * LastActivityDate with it; LastPlaybackCheckIn keeps the last report's time.
 * Their gap is what it added, which a receiver stalled in buffering never played.
 */
const lastReportedPositionTicks = (
  session: SessionInfoDto,
): number | undefined => {
  const position = session.PlayState?.PositionTicks ?? undefined;
  // The server does not move a paused session on.
  if (position === undefined || session.PlayState?.IsPaused) return position;

  const checkIn = Date.parse(session.LastPlaybackCheckIn ?? "");
  const activity = Date.parse(session.LastActivityDate ?? "");
  if (Number.isNaN(checkIn) || Number.isNaN(activity)) return position;

  const added = msToTicks(Math.max(0, activity - checkIn));
  // The server refuses a negative position.
  return Math.max(0, position - added);
};

/**
 * As the receiver identifies itself. A "Chromecast" client may share a token
 * without the server rewriting the token's device, so the phone's stays.
 */
const receiverAuthorization = (session: SessionInfoDto, token: string) =>
  `MediaBrowser Client="${JELLYFIN_RECEIVER_CLIENT}", Device="${encodeURIComponent(
    session.DeviceName ?? "",
  )}", DeviceId="${encodeURIComponent(
    session.DeviceId ?? "",
  )}", Version="${encodeURIComponent(
    session.ApplicationVersion ?? "",
  )}", Token="${token}"`;

/** True when a stop was reported. */
export const reportOrphanedReceiverStop = async (
  ended: EndedReceiverSession,
): Promise<boolean> => {
  try {
    return await reportStop(ended);
  } catch (error) {
    if (ended.signal?.aborted) return false;
    throw error;
  }
};

const reportStop = async (ended: EndedReceiverSession): Promise<boolean> => {
  const { api, playSessionId, signal } = ended;
  if (!api.accessToken) return false;

  const session = await findOrphanedReceiverSession(ended);
  if (!session || signal?.aborted) return false;

  // Not api.axiosInstance: a 401 there would sign the user out.
  const gatewayHeaders = Object.fromEntries(
    Object.entries(getJellyfinHeaders(api.basePath)).filter(
      ([key]) => key.toLowerCase() !== "authorization",
    ),
  );

  const response = await fetch(`${api.basePath}/Sessions/Playing/Stopped`, {
    method: "POST",
    signal,
    headers: {
      ...gatewayHeaders,
      "Content-Type": "application/json",
      Authorization: receiverAuthorization(session, api.accessToken),
    },
    body: JSON.stringify({
      ItemId: session.NowPlayingItem?.Id,
      MediaSourceId: session.PlayState?.MediaSourceId ?? undefined,
      PositionTicks: lastReportedPositionTicks(session),
      // A live stream stays open on the server, its tuner held, until a stop names it.
      LiveStreamId: session.PlayState?.LiveStreamId ?? undefined,
      // Lets the server kill the receiver's transcode right away.
      PlaySessionId: playSessionId,
    }),
  });

  if (!response.ok) {
    throw new Error(`Reporting the receiver stop failed: ${response.status}`);
  }

  return true;
};
