import { waitFor } from "@testing-library/react-native";
import { AxiosError, type InternalAxiosRequestConfig } from "axios";
import {
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";
import { clearMmkv } from "@/test-utils/mmkv";
import { storage } from "@/utils/mmkv";
import { endSeerrSession, SeerrApi } from "./SeerrApi";

// A Seerr whose answers wait for `answer()`, each carrying the cookie
// of `session`.
const answeringLate = (
  session = "late",
  handBack = (config: InternalAxiosRequestConfig) => config,
) => {
  const api = new SeerrApi("https://seerr.example");
  const waiting: (() => void)[] = [];
  api.axios.defaults.adapter = (config) =>
    new Promise((resolve) => {
      waiting.push(() =>
        resolve({
          data: { id: 7, version: "3.4.0" },
          status: 200,
          statusText: "OK",
          headers: { "set-cookie": [`connect.sid=${session}; Path=/`] },
          config: handBack(config),
        }),
      );
    });
  const sent = () => waitFor(() => expect(waiting).toHaveLength(1));
  return { api, sent, answer: () => waiting.shift()?.() };
};

// An answer still on its way when the user signed out put the session's cookie
// back in storage, where it stayed.
describe("a Seerr answer that arrives after the sign-out", () => {
  beforeEach(() => {
    clearMmkv();
    storage.setAny(SEERR_USER_STORAGE_KEY, { id: 7 });
    storage.setAny(SEERR_COOKIES_STORAGE_KEY, ["connect.sid=first"]);
  });

  test("leaves no cookie behind", async () => {
    const { api, sent, answer } = answeringLate();
    const asked = api.publicSettings();
    await sent();

    endSeerrSession();
    answer();
    await asked;

    expect(storage.getString(SEERR_COOKIES_STORAGE_KEY)).toBeUndefined();
    expect(storage.getString(SEERR_USER_STORAGE_KEY)).toBeUndefined();
  });

  test("leaves no cookie behind when it answers a test of the address", async () => {
    storage.remove(SEERR_USER_STORAGE_KEY);
    const { api, sent, answer } = answeringLate();
    const asked = api.test({ quiet: true });
    await sent();

    endSeerrSession();
    answer();
    await asked;

    expect(storage.getString(SEERR_COOKIES_STORAGE_KEY)).toBeUndefined();
  });

  // A sign-in that ends after its account has left drops what it stored. By
  // then the next account can be signing in.
  test("leaves alone a sign-in under way when a previous one is dropped", async () => {
    endSeerrSession();
    const next = answeringLate("next");
    const primed = next.api.test({ quiet: true });
    await next.sent();

    new SeerrApi("https://seerr.example").forget();
    next.answer();
    await primed;

    expect(storage.get(SEERR_COOKIES_STORAGE_KEY)).toContain(
      "connect.sid=next",
    );
  });

  // axios copies the config in some cases, so the answer's is not always the
  // object the request left with.
  test("leaves no cookie behind when the answer holds a copy of its config", async () => {
    const { api, sent, answer } = answeringLate("late", (config) => ({
      ...config,
    }));
    const asked = api.publicSettings();
    await sent();

    endSeerrSession();
    answer();
    await asked;

    expect(storage.getString(SEERR_COOKIES_STORAGE_KEY)).toBeUndefined();
  });

  test.each([
    ["a copy of its config", (c: InternalAxiosRequestConfig) => ({ ...c })],
    [
      "a config of its own",
      ({ headers }: InternalAxiosRequestConfig) => ({ headers }),
    ],
  ])(
    "keeps the current session's cookie when the answer holds %s",
    async (_, handBack) => {
      const { api, sent, answer } = answeringLate("current", handBack);
      const asked = api.publicSettings();
      await sent();

      answer();
      await asked;

      expect(storage.get(SEERR_COOKIES_STORAGE_KEY)).toContain(
        "connect.sid=current",
      );
    },
  );

  // The next sign-in opens its own session, which neither the sign-out nor the
  // previous session's late answer may touch.
  test("leaves alone the session signed in to right after", async () => {
    const previous = answeringLate("previous");
    const asked = previous.api.publicSettings();
    await previous.sent();
    endSeerrSession();

    const next = answeringLate("next");
    const signedIn = next.api.login("sam", "secret");
    await next.sent();
    next.answer();
    await signedIn;
    previous.answer();
    await asked;

    expect(storage.get(SEERR_COOKIES_STORAGE_KEY)).toContain(
      "connect.sid=next",
    );
    expect(storage.get(SEERR_USER_STORAGE_KEY)).toMatchObject({ id: 7 });
  });

  test("keeps the cookie of an answer that arrives while signed in", async () => {
    const { api, sent, answer } = answeringLate();
    const asked = api.publicSettings();
    await sent();

    answer();
    await asked;

    expect(storage.get(SEERR_COOKIES_STORAGE_KEY)).toEqual([
      "connect.sid=late",
      "Path=/",
    ]);
  });

  test("leaves the next session alone when it was refused", async () => {
    const api = new SeerrApi("https://seerr.example");
    let refuse = () => {};
    api.axios.defaults.adapter = (config) =>
      new Promise((_, reject) => {
        refuse = () =>
          reject(
            new AxiosError("Refused", undefined, config, undefined, {
              status: 403,
              statusText: "",
              headers: {},
              data: "",
              config,
            }),
          );
      });
    const asked = api.axios.get("/api/v1/auth/me").catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve));

    endSeerrSession();
    storage.setAny(SEERR_USER_STORAGE_KEY, { id: 8 });
    refuse();
    await asked;

    expect(storage.get(SEERR_USER_STORAGE_KEY)).toMatchObject({ id: 8 });
  });
});
