import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { renderHook } from "@testing-library/react-native";
import { Permission } from "@/features/seerr/permissions";
import { MediaType } from "@/features/seerr/types";
import { useSeriesRequest } from "./useSeriesRequest";

let mockSeerrApi: object | undefined = {};
let mockSeerrUser: { permissions: number } | undefined;
let mockConnected = true;

jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: mockSeerrApi, seerrUser: mockSeerrUser }),
}));
jest.mock("@/hooks/useNetworkStatus", () => ({
  useNetworkStatus: () => ({ isConnected: mockConnected }),
}));

const show: BaseItemDto = {
  Id: "series-1",
  Type: "Series",
  Name: "South Park",
  ProductionYear: 1997,
  Overview: "Four boys.",
  ProviderIds: { Tmdb: "2190" },
};

// renderHook resolves once the first render is committed.
const target = async (item: BaseItemDto = show, offline = false) =>
  (await renderHook(() => useSeriesRequest(item, offline))).result.current;

beforeEach(() => {
  mockSeerrApi = {};
  mockSeerrUser = { permissions: Permission.REQUEST };
  mockConnected = true;
});

describe("useSeriesRequest", () => {
  test("is the show's request sheet target, by its TMDB id", async () => {
    expect(await target()).toEqual({
      mediaType: MediaType.TV,
      id: 2190,
      title: "South Park",
      year: "1997",
      overview: "Four boys.",
      libraryId: "series-1",
    });
  });

  test("a series request permission is enough", async () => {
    mockSeerrUser = { permissions: Permission.REQUEST_TV };
    expect((await target())?.id).toBe(2190);
  });

  test("is undefined without Seerr, a connection, or the page online", async () => {
    mockSeerrApi = undefined;
    expect(await target()).toBeUndefined();
    mockSeerrApi = {};
    mockConnected = false;
    expect(await target()).toBeUndefined();
    mockConnected = true;
    expect(await target(show, true)).toBeUndefined();
  });

  test("is undefined for a user who may not request series", async () => {
    mockSeerrUser = { permissions: Permission.REQUEST_MOVIE };
    expect(await target()).toBeUndefined();
    mockSeerrUser = undefined;
    expect(await target()).toBeUndefined();
  });

  test("is undefined for a show Jellyfin never matched on TMDB, or a film", async () => {
    expect(await target({ ...show, ProviderIds: {} })).toBeUndefined();
    expect(
      await target({ ...show, ProviderIds: { Tmdb: "0" } }),
    ).toBeUndefined();
    expect(await target({ ...show, Type: "Movie" })).toBeUndefined();
  });
});
