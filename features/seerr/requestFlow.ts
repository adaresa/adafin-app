import { type MediaRequest, MediaRequestStatus } from "./types";

export type RequestOutcome =
  | { kind: "requested" }
  | { kind: "declined" }
  | { kind: "failed" }
  | { kind: "refused"; message: string | undefined };

export const refusalMessage = (error: unknown): string | undefined => {
  const data = (error as { response?: { data?: { message?: unknown } } })
    ?.response?.data;
  return typeof data?.message === "string" ? data.message : undefined;
};

const outcomeOf = (request: MediaRequest): RequestOutcome => {
  switch (request.status) {
    case MediaRequestStatus.DECLINED:
      return { kind: "declined" };
    case MediaRequestStatus.FAILED:
      return { kind: "failed" };
    default:
      return { kind: "requested" };
  }
};

const sending = new Set<string>();

// The refresh is not awaited, or the sheet stays open while every row reloads.
// One request per key at a time: Android TV can deliver a press twice, and
// Seerr can file both of two concurrent requests for a title.
export const sendSeerrRequest = async ({
  key,
  send,
  refresh,
  onOutcome,
}: {
  key: string;
  send: () => Promise<MediaRequest>;
  refresh: () => Promise<unknown>;
  onOutcome: (outcome: RequestOutcome) => void;
}): Promise<void> => {
  if (sending.has(key)) return;
  sending.add(key);
  let outcome: RequestOutcome;
  try {
    outcome = outcomeOf(await send());
  } catch (error) {
    outcome = { kind: "refused", message: refusalMessage(error) };
  } finally {
    sending.delete(key);
  }
  refresh().catch(() => {});
  onOutcome(outcome);
};

// Seerr answers 403 to a lost session and to a refused action alike; only a
// refused read (not another user's request detail) means the session is gone.
export const endsSeerrSession = (
  status: number | undefined,
  method: string | undefined,
  path: string | undefined,
): boolean =>
  status === 403 &&
  (method ?? "get").toLowerCase() === "get" &&
  !/\/request\/\d+$/.test(path ?? "");
