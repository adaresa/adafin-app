/** Another way to Seerr than its own address. */
export interface SeerrRelay {
  baseUrl: string;
  /** Read for each call: who is signed in can change. */
  headers: () => Record<string, string>;
  /** Drops the sessions it keeps. */
  forget: () => void;
}

/** The apps talk to Seerr itself; a browser can't (`relay.web.ts`). */
export const seerrRelay: SeerrRelay | undefined = undefined;
