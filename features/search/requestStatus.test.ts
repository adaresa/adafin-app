import {
  type MediaInfo,
  type MediaRequest,
  MediaRequestStatus,
  MediaStatus,
} from "@/features/seerr/types";
import {
  cancellable,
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

describe("cancellable", () => {
  const asked = (id: number, status: MediaRequestStatus, by: number) =>
    ({ id, status, requestedBy: { id: by } }) as MediaRequest;
  const info = {
    requests: [
      asked(1, MediaRequestStatus.PENDING, 7),
      asked(2, MediaRequestStatus.APPROVED, 7),
      asked(3, MediaRequestStatus.PENDING, 8),
    ],
  } as MediaInfo;

  test("only the user's own requests still waiting for approval", () => {
    expect(cancellable(info, 7).map((r) => r.id)).toEqual([1]);
  });

  test("nothing without a signed-in user or requests", () => {
    expect(cancellable(info, undefined)).toEqual([]);
    expect(cancellable(undefined, 7)).toEqual([]);
  });
});
