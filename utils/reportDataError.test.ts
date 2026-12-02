// The real log is under test, not the silent double `test-utils/unitSetup.ts` installs.
jest.unmock("@/utils/log");

import { AxiosError, type AxiosResponse } from "axios";
import { clearMmkv } from "@/test-utils/mmkv";
import { readFromLog } from "./log";
import { reportDataError } from "./reportDataError";

// The session's memory outlives a test, so each one fails in its own place.
let serverCount = 0;
const newServer = () => `https://data-${++serverCount}.example.com`;

const httpError = (
  server: string,
  path: string,
  status: number,
  headers: Record<string, string> = {},
  data?: unknown,
) =>
  new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_RESPONSE,
    { method: "get", url: `${server}${path}`, headers: {} as never },
    {},
    { status, headers, data, config: {} } as unknown as AxiosResponse,
  );

const STALE = "5e1c0f9d2b7a4c38a6e2d4f1b3c5a7e9";
const OTHER_STALE = "9a8b7c6d5e4f40312a1b0c9d8e7f6a5b";
const unknownParent = (server: string, query: string, path = "/Items") =>
  httpError(
    server,
    `${path}?userId=u1&${query}`,
    400,
    { "content-type": "text/plain", server: "Kestrel" },
    "Error processing request.",
  );

beforeEach(() => clearMmkv());

// Which query asked, on which route, once per session, and nothing that names
// the library or the server. The session's memory outlives a test, so these
// query names are this test's own.
test("an id the server no longer has is logged once per query and route, without the id", () => {
  const server = newServer();
  reportDataError(
    "query",
    ["stale-grid", STALE],
    unknownParent(server, `parentId=${STALE}&limit=36`),
  );
  // The same query and route again, for another server and another id.
  reportDataError(
    "query",
    ["stale-grid", OTHER_STALE],
    unknownParent(newServer(), `parentId=${OTHER_STALE}`),
  );
  reportDataError(
    "query",
    ["stale-count", STALE],
    unknownParent(server, `parentId=${STALE}&limit=0`),
  );
  reportDataError(
    "query",
    ["stale-grid", STALE],
    unknownParent(server, `parentId=${STALE}`, "/Items/Filters"),
  );
  // Not a stale id, so not written here.
  reportDataError(
    "query",
    ["stale-grid", STALE],
    unknownParent(newServer(), `parentId=${STALE}&years=NaN`),
  );

  const entries = readFromLog();
  const line = (key: string, route: string) => ({
    level: "WARN",
    message: "Asked for an id the server no longer has",
    data: { source: "query", key, method: "GET", route, status: 400 },
  });
  expect(
    entries.map(({ level, message, data }) => ({ level, message, data })),
  ).toEqual([
    line("stale-grid", "/Items"),
    line("stale-count", "/Items"),
    line("stale-grid", "/Items/Filters"),
  ]);
  const written = JSON.stringify(entries);
  for (const secret of [STALE, OTHER_STALE, "example.com", "processing"]) {
    expect(written).not.toContain(secret);
  }
});

test("any other failure is left to where it is handled", () => {
  reportDataError(
    "query",
    ["library-items"],
    httpError(newServer(), "/Items", 500),
  );
  reportDataError("mutation", undefined, new Error("boom"));
  expect(readFromLog()).toEqual([]);
});
