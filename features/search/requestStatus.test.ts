import {
  type MediaInfo,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
} from "@/features/seerr/types";
import {
  cancellableRequests,
  endedRequestState,
  requestRowState,
  requestTone,
  sheetAction,
  titleRequestState,
} from "./requestStatus";

const media = (
  status?: MediaStatus,
  requests: MediaRequestStatus[] = [],
): MediaInfo =>
  ({
    status,
    requests: requests.map((s, i) => ({ id: i, status: s })),
  }) as MediaInfo;

const request = (
  status: MediaRequestStatus,
  mediaStatus?: MediaStatus,
  extra: Partial<MediaRequest> = {},
): MediaRequest =>
  ({
    id: 1,
    status,
    media: { status: mediaStatus, status4k: MediaStatus.UNKNOWN },
    ...extra,
  }) as MediaRequest;

describe("titleRequestState", () => {
  test.each([
    [MediaStatus.AVAILABLE, "available"],
    [MediaStatus.PARTIALLY_AVAILABLE, "partial"],
    [MediaStatus.PROCESSING, "approved"],
    [MediaStatus.PENDING, "requested"],
    [MediaStatus.BLOCKLISTED, "blocked"],
  ])("library status %i is %s", (status, state) => {
    expect(titleRequestState(media(status))).toBe(state);
  });

  test("a title Seerr has never seen has nothing asked", () => {
    expect(titleRequestState(undefined)).toBe("none");
    expect(titleRequestState(media(MediaStatus.UNKNOWN))).toBe("none");
  });

  test("without a library status, the open requests tell", () => {
    expect(
      titleRequestState(
        media(MediaStatus.UNKNOWN, [MediaRequestStatus.PENDING]),
      ),
    ).toBe("requested");
    expect(
      titleRequestState(
        media(undefined, [
          MediaRequestStatus.DECLINED,
          MediaRequestStatus.APPROVED,
        ]),
      ),
    ).toBe("approved");
  });

  // Seen after Approve: the card was gone, and the page still said "Requested".
  test("a title left waiting says what became of its request", () => {
    const { APPROVED, FAILED, PENDING } = MediaRequestStatus;
    const waiting = (...requests: MediaRequestStatus[]) =>
      titleRequestState(media(MediaStatus.PENDING, requests));
    expect(waiting(APPROVED)).toBe("approved");
    expect(waiting(FAILED)).toBe("failed");
    expect(waiting(FAILED, PENDING)).toBe("requested");
  });

  test("a deleted title can be asked for again unless a request is open", () => {
    expect(titleRequestState(media(MediaStatus.DELETED))).toBe("none");
    expect(
      titleRequestState(
        media(MediaStatus.DELETED, [MediaRequestStatus.PENDING]),
      ),
    ).toBe("requested");
  });
});

describe("requestRowState", () => {
  test("declined and failed say so whatever the library holds", () => {
    expect(
      requestRowState(
        request(MediaRequestStatus.DECLINED, MediaStatus.AVAILABLE),
      ),
    ).toBe("declined");
    expect(requestRowState(request(MediaRequestStatus.FAILED))).toBe("failed");
  });

  test("the library's status tells how far an approved request got", () => {
    expect(
      requestRowState(
        request(MediaRequestStatus.APPROVED, MediaStatus.PROCESSING),
      ),
    ).toBe("approved");
    expect(
      requestRowState(
        request(MediaRequestStatus.APPROVED, MediaStatus.PARTIALLY_AVAILABLE),
      ),
    ).toBe("partial");
    expect(
      requestRowState(
        request(MediaRequestStatus.COMPLETED, MediaStatus.AVAILABLE),
      ),
    ).toBe("available");
  });

  test("pending is Requested; approved but still pending in the library is Approved", () => {
    expect(
      requestRowState(request(MediaRequestStatus.PENDING, MediaStatus.PENDING)),
    ).toBe("requested");
    expect(
      requestRowState(
        request(MediaRequestStatus.APPROVED, MediaStatus.PENDING),
      ),
    ).toBe("approved");
  });

  test("without a library status the request's own status is used", () => {
    expect(requestRowState(request(MediaRequestStatus.APPROVED))).toBe(
      "approved",
    );
    expect(requestRowState(request(MediaRequestStatus.COMPLETED))).toBe(
      "available",
    );
    expect(requestRowState(request(MediaRequestStatus.PENDING))).toBe(
      "requested",
    );
    expect(
      requestRowState(request(MediaRequestStatus.PENDING, MediaStatus.DELETED)),
    ).toBe("requested");
  });

  test("a 4K request reads the 4K status", () => {
    expect(
      requestRowState(
        request(MediaRequestStatus.APPROVED, MediaStatus.UNKNOWN, {
          is4k: true,
          media: {
            status: MediaStatus.UNKNOWN,
            status4k: MediaStatus.AVAILABLE,
          } as MediaInfo,
        }),
      ),
    ).toBe("available");
  });
});

test("each state has a tone", () => {
  expect(requestTone("available")).toBe("positive");
  expect(requestTone("partial")).toBe("positive");
  expect(requestTone("approved")).toBe("waiting");
  expect(requestTone("requested")).toBe("neutral");
  expect(requestTone("declined")).toBe("danger");
});

describe("sheetAction", () => {
  const base = {
    state: "none" as const,
    canRequest: false,
    requestMore: false,
    inLibrary: false,
  };
  test("request, request more, open, or nothing", () => {
    expect(sheetAction({ ...base, canRequest: true })).toBe("request");
    expect(sheetAction({ ...base, state: "partial", requestMore: true })).toBe(
      "requestMore",
    );
    expect(sheetAction({ ...base, state: "available", inLibrary: true })).toBe(
      "open",
    );
    expect(sheetAction({ ...base, state: "available" })).toBe("none");
    expect(sheetAction({ ...base, state: "requested" })).toBe("none");
  });
});

describe("cancellableRequests", () => {
  const by = (
    id: number,
    userId: number,
    status = MediaRequestStatus.PENDING,
  ): MediaRequest =>
    ({ id, status, requestedBy: { id: userId } }) as MediaRequest;
  const asked = (...requests: MediaRequest[]) => ({ requests }) as MediaInfo;

  test("only the user's own requests that still wait", () => {
    const mine = by(1, 7);
    const requests = cancellableRequests(
      asked(
        mine,
        by(2, 8),
        by(3, 7, MediaRequestStatus.APPROVED),
        by(4, 7, MediaRequestStatus.DECLINED),
      ),
      7,
    );
    expect(requests).toEqual([mine]);
  });

  test("opened from one request, only that one", () => {
    expect(
      cancellableRequests(asked(by(1, 7), by(2, 7)), 7, 2).map((r) => r.id),
    ).toEqual([2]);
  });

  test("nothing without a signed-in Seerr user or a known title", () => {
    expect(cancellableRequests(asked(by(1, 7)), undefined)).toEqual([]);
    expect(cancellableRequests(undefined, 7)).toEqual([]);
  });
});

describe("endedRequestState", () => {
  const mine = (id: number, status: MediaRequestStatus, userId = 7) =>
    ({ id, status, requestedBy: { id: userId } }) as MediaRequest;
  const title = (requests: MediaRequest[], status = MediaStatus.UNKNOWN) =>
    ({ status, requests }) as MediaInfo;
  const { DECLINED, FAILED, PENDING } = MediaRequestStatus;

  test("says how the user's last request ended", () => {
    expect(endedRequestState(title([mine(1, DECLINED)]), 7)).toBe("declined");
    expect(
      endedRequestState(title([mine(2, FAILED), mine(1, DECLINED)]), 7),
    ).toBe("failed");
  });

  test("the request the sheet was opened on comes before a newer one", () => {
    const requests = [mine(1, DECLINED), mine(2, FAILED)];
    expect(endedRequestState(title(requests), 7, 1)).toBe("declined");
  });

  test("not for someone else's request, nor once the title is asked for or there", () => {
    expect(endedRequestState(title([mine(1, DECLINED, 8)]), 7)).toBeUndefined();
    expect(
      endedRequestState(title([mine(1, DECLINED), mine(2, PENDING, 8)]), 7),
    ).toBeUndefined();
    expect(
      endedRequestState(title([mine(1, DECLINED)], MediaStatus.AVAILABLE), 7),
    ).toBeUndefined();
  });
});
