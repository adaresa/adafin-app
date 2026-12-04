/**
 * The flow tests' server, as `e2e/flows/server.py` seeded it: its addresses,
 * test accounts and the ids of what it holds.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** How long a flow waits for the server to answer before it fails. */
export const FLOW_WAIT_MS = 15_000;

/**
 * Asks the server until `check` passes, as `waitFor` does for the screen. For
 * what the server holds: `waitFor` wraps each try in React's `act`, and a
 * request in flight then overlaps the next render's.
 */
export const onServer = async <T>(
  check: () => Promise<T>,
  { timeout = FLOW_WAIT_MS, interval = 250 } = {},
): Promise<T> => {
  const deadline = Date.now() + timeout;
  for (;;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((resolve) => setTimeout(resolve, interval));
    }
  }
};

export interface FlowAccount {
  readonly name: string;
  readonly password: string;
  readonly id: string;
}

export interface FlowItem {
  readonly id: string;
  readonly runTimeTicks?: number;
}

export interface FlowManhwa {
  readonly seriesId: string;
  readonly title: string;
  readonly books: readonly {
    readonly id: string;
    readonly number: string;
    /** Source pages. */
    readonly pages: number;
    /** Api 2's tiles: its strip images (two for the tall second page). */
    readonly tiles?: number;
  }[];
}

export interface FlowServer {
  /** Jellyfin behind the front, with the capability document, the manhwa bridge and Komga. */
  readonly url: string;
  /**
   * The same server with the Adafin plugin's capability document: manhwa api 2 from
   * Jellyfin's Books library, with the bridge's api 1 in `also`.
   */
  readonly api2Url: string;
  /** The same Jellyfin on its own port: a stock server, no capability document. */
  readonly stockUrl: string;
  readonly seerrUrl: string;
  readonly serverId: string;
  readonly version: string;
  readonly users: { readonly root: FlowAccount; readonly viewer: FlowAccount };
  readonly libraries: Readonly<Record<string, string>>;
  readonly movies: Readonly<Record<string, FlowItem>>;
  readonly series: { readonly name: string; readonly id: string };
  readonly episodes: readonly (FlowItem & {
    readonly name: string;
    readonly index: number;
  })[];
  /** Api 1: Komga's ids, through the bridge. */
  readonly manhwa: FlowManhwa;
  /** Api 2: the same chapters as Jellyfin items, through the plugin. */
  readonly manhwa2: FlowManhwa;
}

const SERVER_FILE = join(
  __dirname,
  "..",
  "..",
  "e2e",
  "flows",
  ".state",
  "server.json",
);

let cached: FlowServer | undefined;

/** The seeded server; throws with the command to run when there is none. */
export const flowServer = (): FlowServer => {
  if (cached) return cached;
  try {
    cached = JSON.parse(readFileSync(SERVER_FILE, "utf8")) as FlowServer;
  } catch {
    throw new Error(
      "No flow test server: start it with `bun run e2e:flows:up`, then run `bun run test:flows`.",
    );
  }
  return cached;
};
