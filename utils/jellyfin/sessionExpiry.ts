import { isAxiosError } from "axios";

/** At the end of the path: a base path can carry any name. */
const QUICK_CONNECT_ROUTE =
  /\/quickconnect\/(?:enabled|initiate|connect|authorize)\/?$/i;

const pathOf = (url: string) => url.split(/[?#]/)[0];

/**
 * Any 401 ends the session, except Quick Connect's: approval answers 401
 * while it is turned off, and the token still works.
 */
export const endsSession = (error: unknown): boolean =>
  isAxiosError(error) &&
  error.response?.status === 401 &&
  !QUICK_CONNECT_ROUTE.test(pathOf(error.config?.url ?? ""));
