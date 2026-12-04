import type { Api } from "@jellyfin/sdk";
import { JellyfinManhwaSession } from "@/features/manhwa/session/JellyfinManhwaSession";
import { Limiter } from "@/features/manhwa/session/limiter";
import { ManhwaSession } from "@/features/manhwa/session/ManhwaSession";
import {
  capabilitiesUrl,
  parseCapabilitiesDocument,
} from "@/utils/capabilities/parse";
import { createManhwaSource } from "./index";

const SERVER = "https://media.example.com/jellyfin";
const DOC_URL = capabilitiesUrl(SERVER);

const API1 = {
  api: 1,
  exchange: "/manhwa-auth/native/exchange",
  library: "/manhwa-auth/v1/library",
  komga: "/manhwa/api/v1",
  offline: true,
  maxConcurrentRequests: 3,
};
const API2 = { api: 2, base: "manhwa" };

const manhwaOf = (manhwa: unknown) =>
  parseCapabilitiesDocument({ schema: 1, features: { manhwa } }, DOC_URL);

const sourceOf = (manhwa: unknown) => {
  const feature = manhwaOf(manhwa)?.manhwa;
  return feature
    ? createManhwaSource(feature, {
        api: { basePath: `${SERVER}/` } as Api,
        deviceId: () => "device",
      })
    : undefined;
};

const openOptions = {
  token: () => "token",
  authorization: () => 'MediaBrowser Token="token"',
  limiter: new Limiter(4),
  gatewayHeaders: () => undefined,
  onAccess: () => {},
};

describe("which manhwa API the app reads", () => {
  test("api 2 alone: the plugin's routes, relative to the capabilities URL", () => {
    expect(manhwaOf(API2)).toEqual({
      manhwa: {
        api: 2,
        baseUrl: `${SERVER}/adafin/v1/manhwa`,
        offline: true,
        maxConcurrentRequests: 4,
      },
      manhwaNeedsUpdate: false,
    });
    const source = sourceOf(API2);
    expect(source?.api).toBe(2);
    expect(source?.pagesUrl("c")).toBe(
      `${SERVER}/adafin/v1/manhwa/chapters/c/pages`,
    );
    expect(source?.openSession(openOptions)).toBeInstanceOf(
      JellyfinManhwaSession,
    );
  });

  test("api 1 with api 2 in `also`: api 2 wins", () => {
    const source = sourceOf({ ...API1, also: [API2] });
    expect(source?.api).toBe(2);
    expect(source?.key).toBe(`2|${SERVER}/adafin/v1/manhwa|${SERVER}`);
  });

  test("api 1 alone, or with only entries this app cannot use: the bridge", () => {
    for (const manhwa of [
      API1,
      { ...API1, also: [{ api: 3, base: "x" }, "junk", { api: 2 }] },
    ]) {
      const source = sourceOf(manhwa);
      expect(source?.api).toBe(1);
      expect(source?.maxConcurrentRequests).toBe(3);
      expect(source?.openSession(openOptions)).toBeInstanceOf(ManhwaSession);
    }
  });

  test("a broken api 2 entry leaves the working api 1", () => {
    expect(
      sourceOf({ ...API1, also: [{ api: 2, base: "javascript:x" }] })?.api,
    ).toBe(1);
  });

  test("only newer APIs: nothing to read, and an update is asked for", () => {
    expect(manhwaOf({ api: 3, also: [{ api: 4 }] })).toEqual({
      manhwaNeedsUpdate: true,
    });
    // A newer one beside one this app speaks is no reason to update.
    expect(manhwaOf({ ...API1, also: [{ api: 3 }] })?.manhwaNeedsUpdate).toBe(
      false,
    );
  });

  test("neither API offered: no manhwa, so no Read tab", () => {
    for (const manhwa of [undefined, {}, { api: 2 }, { also: [{ api: 2 }] }]) {
      expect(manhwaOf(manhwa)?.manhwa).toBeUndefined();
    }
  });
});
