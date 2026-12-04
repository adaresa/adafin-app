import { applyCapabilitiesOutcome } from "./atoms";
import {
  capabilitiesUrl,
  classifyCapabilitiesResponse,
  parseCapabilitiesDocument,
  serverKey,
} from "./parse";
import { withCapabilitySeerrUrl } from "./seerr";

const DOC_URL = "https://media.example.com/adafin/v1/capabilities";

// The document production serves today (probed 2026-12-01).
const PRODUCTION = {
  schema: 1,
  features: {
    manhwa: {
      api: 1,
      exchange: "/manhwa-auth/native/exchange",
      library: "/manhwa-auth/v1/library",
      komga: "/manhwa/api/v1",
      offline: true,
      maxConcurrentRequests: 4,
    },
    seerr: { url: "https://seerr.example.com" },
  },
};

const ok = (body: unknown) => ({
  status: 200,
  body: typeof body === "string" ? body : JSON.stringify(body),
});

describe("classifyCapabilitiesResponse", () => {
  test("reads the production document, resolving paths on the same origin", () => {
    expect(classifyCapabilitiesResponse(ok(PRODUCTION), DOC_URL)).toEqual({
      kind: "document",
      capabilities: {
        manhwa: {
          api: 1,
          exchangeUrl: "https://media.example.com/manhwa-auth/native/exchange",
          libraryUrl: "https://media.example.com/manhwa-auth/v1/library",
          komgaUrl: "https://media.example.com/manhwa/api/v1",
          offline: true,
          maxConcurrentRequests: 4,
        },
        manhwaNeedsUpdate: false,
        seerrUrl: "https://seerr.example.com",
      },
    });
  });

  test("a Jellyfin under a base path still gets paths absolute on its origin", () => {
    const docUrl = capabilitiesUrl("https://host.example/jellyfin/");
    expect(docUrl).toBe("https://host.example/jellyfin/adafin/v1/capabilities");
    const result = classifyCapabilitiesResponse(ok(PRODUCTION), docUrl);
    expect(
      result.kind === "document" &&
        result.capabilities.manhwa?.api === 1 &&
        result.capabilities.manhwa.libraryUrl,
    ).toBe("https://host.example/manhwa-auth/v1/library");
  });

  test("relative paths resolve against the document's own URL (RFC 3986)", () => {
    const doc = {
      schema: 1,
      features: {
        manhwa: {
          api: 1,
          exchange: "x",
          library: "../lib",
          komga: "//other.example/k/",
        },
      },
    };
    const result = parseCapabilitiesDocument(doc, DOC_URL);
    expect(result?.manhwa).toMatchObject({
      exchangeUrl: "https://media.example.com/adafin/v1/x",
      libraryUrl: "https://media.example.com/adafin/lib",
      komgaUrl: "https://other.example/k",
    });
  });

  test.each([
    ["404", { status: 404, body: "" }],
    ["410", { status: 410, body: "" }],
    ["Jellyfin's web page instead of JSON", ok("<!doctype html><html></html>")],
    ["no schema", ok({ features: PRODUCTION.features })],
    ["an unknown schema", ok({ ...PRODUCTION, schema: 2 })],
    ["JSON that is not an object", ok([1, 2])],
  ])("%s means no Adafin extras", (_, response) => {
    expect(classifyCapabilitiesResponse(response, DOC_URL)).toEqual({
      kind: "none",
    });
  });

  test.each([500, 502, 503, 504, 401, 429])(
    "%i is transient, so the last answer is kept",
    (status) => {
      expect(
        classifyCapabilitiesResponse({ status, body: "" }, DOC_URL),
      ).toEqual({ kind: "transient" });
    },
  );

  test("ignores unknown features and fields", () => {
    const result = parseCapabilitiesDocument(
      {
        ...PRODUCTION,
        extra: true,
        features: {
          ...PRODUCTION.features,
          futureFeature: { api: 1, base: "/somewhere" },
          manhwa: { ...PRODUCTION.features.manhwa, futureField: "x" },
        },
      },
      DOC_URL,
    );
    expect(result?.manhwa?.api === 1 && result.manhwa.exchangeUrl).toBe(
      "https://media.example.com/manhwa-auth/native/exchange",
    );
    expect(Object.keys(result ?? {}).sort()).toEqual([
      "manhwa",
      "manhwaNeedsUpdate",
      "seerrUrl",
    ]);
  });

  test("hides a manhwa API newer than this app and flags the update", () => {
    const result = parseCapabilitiesDocument(
      {
        schema: 1,
        features: { manhwa: { ...PRODUCTION.features.manhwa, api: 3 } },
      },
      DOC_URL,
    );
    expect(result).toEqual({ manhwaNeedsUpdate: true });
  });

  test("drops manhwa when a path it needs is missing or not http(s)", () => {
    for (const manhwa of [
      { ...PRODUCTION.features.manhwa, exchange: undefined },
      { ...PRODUCTION.features.manhwa, library: "" },
      { ...PRODUCTION.features.manhwa, komga: "javascript:alert(1)" },
      { ...PRODUCTION.features.manhwa, api: "1" },
    ]) {
      expect(
        parseCapabilitiesDocument({ schema: 1, features: { manhwa } }, DOC_URL)
          ?.manhwa,
      ).toBeUndefined();
    }
  });

  test.each([
    [undefined, 4],
    [0, 1],
    [-3, 1],
    [2.7, 2],
    [8, 6],
    [100, 6],
    ["4", 4],
  ])("maxConcurrentRequests %p is clamped to %i", (value, expected) => {
    const result = parseCapabilitiesDocument(
      {
        schema: 1,
        features: {
          manhwa: {
            ...PRODUCTION.features.manhwa,
            maxConcurrentRequests: value,
          },
        },
      },
      DOC_URL,
    );
    expect(result?.manhwa?.maxConcurrentRequests).toBe(expected);
  });

  test("takes only an absolute http(s) Seerr URL", () => {
    const seerr = (url: unknown) =>
      parseCapabilitiesDocument(
        { schema: 1, features: { seerr: { url } } },
        DOC_URL,
      )?.seerrUrl;
    expect(seerr("https://seerr.example.com/")).toBe(
      "https://seerr.example.com",
    );
    expect(seerr("/seerr")).toBeUndefined();
    expect(seerr("ftp://seerr.example.com")).toBeUndefined();
    expect(seerr(42)).toBeUndefined();
  });

  test("reads the Home feeds (S1), resolving their paths", () => {
    const home = (value: unknown) =>
      parseCapabilitiesDocument(
        { schema: 1, features: { home: value } },
        DOC_URL,
      )?.home;
    expect(
      home({
        api: 1,
        continue: "/adafin/v1/home/continue",
        new: "/adafin/v1/home/new",
        hide: "/adafin/v1/home/continue/hide",
      }),
    ).toEqual({
      api: 1,
      continueUrl: "https://media.example.com/adafin/v1/home/continue",
      newUrl: "https://media.example.com/adafin/v1/home/new",
      hideUrl: "https://media.example.com/adafin/v1/home/continue/hide",
    });
    // No hide endpoint: the feeds still count.
    expect(
      home({ api: 1, continue: "/c", new: "/n" })?.hideUrl,
    ).toBeUndefined();
  });

  test.each([
    ["a newer major API", { api: 2, continue: "/c", new: "/n" }],
    ["no continue feed", { api: 1, new: "/n" }],
    ["no new feed", { api: 1, continue: "/c" }],
    ["no api", { continue: "/c", new: "/n" }],
    ["not an object", true],
  ])("leaves Home on the device for %s", (_, value) => {
    const result = parseCapabilitiesDocument(
      { schema: 1, features: { home: value } },
      DOC_URL,
    );
    expect(result).toBeDefined();
    expect(result?.home).toBeUndefined();
  });
});

describe("the capabilities cache", () => {
  const document = classifyCapabilitiesResponse(ok(PRODUCTION), DOC_URL);

  test("a transient failure keeps the last answer for that server", () => {
    const cache = applyCapabilitiesOutcome(
      {},
      "https://media.example.com",
      document,
    );
    expect(
      applyCapabilitiesOutcome(cache, "https://media.example.com", {
        kind: "transient",
      }),
    ).toBe(cache);
  });

  test("a definite 'none' replaces a document", () => {
    const cache = applyCapabilitiesOutcome(
      {},
      "https://media.example.com",
      document,
    );
    const after = applyCapabilitiesOutcome(cache, "https://media.example.com", {
      kind: "none",
    });
    expect(after[serverKey("https://media.example.com")]).toEqual({
      kind: "none",
    });
  });

  test("one server typed two ways is one cache entry", () => {
    expect(serverKey("https://Media.Example.com/")).toBe(
      serverKey("https://media.example.com"),
    );
    expect(serverKey("https://host/jellyfin/")).toBe("https://host/jellyfin");
    expect(serverKey("https://host/jellyfin")).not.toBe(
      serverKey("https://host"),
    );
  });
});

describe("manhwa requests", () => {
  const requests = (value: unknown) =>
    parseCapabilitiesDocument(
      { schema: 1, features: { manhwaRequests: value } },
      DOC_URL,
    )?.manhwaRequests;

  test("reads the feature, resolving its base on the same origin", () => {
    expect(requests({ api: 1, base: "/manhwa-auth/v1/requests/" })).toEqual({
      api: 1,
      baseUrl: "https://media.example.com/manhwa-auth/v1/requests",
    });
  });

  test("a newer API, no base or no version leaves it out", () => {
    expect(requests({ api: 2, base: "/r" })).toBeUndefined();
    expect(requests({ api: 1 })).toBeUndefined();
    expect(requests({ base: "/r" })).toBeUndefined();
    expect(requests(true)).toBeUndefined();
  });
});

describe("the Seerr URL precedence", () => {
  test("the server's URL fills an empty setting", () => {
    expect(
      withCapabilitySeerrUrl({ seerrServerUrl: undefined }, "https://s.example")
        .seerrServerUrl,
    ).toBe("https://s.example");
    expect(
      withCapabilitySeerrUrl({ seerrServerUrl: "  " }, "https://s.example")
        .seerrServerUrl,
    ).toBe("https://s.example");
  });

  test("a value the user or the plugin set wins", () => {
    const settings = { seerrServerUrl: "https://mine.example" };
    expect(withCapabilitySeerrUrl(settings, "https://s.example")).toBe(
      settings,
    );
  });

  test("no advertised URL changes nothing", () => {
    const settings = { seerrServerUrl: undefined };
    expect(withCapabilitySeerrUrl(settings, undefined)).toBe(settings);
  });
});
