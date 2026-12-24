import type { ServerProbe } from "../types";
import { fetchProbe } from "./fetchProbe";

/**
 * For services without an unauthenticated health endpoint: any response, even
 * 4xx, picks https vs http. It cannot detect a wrong service.
 */
export const reachabilityProbe: ServerProbe = async (url, signal, headers) => {
  try {
    await fetchProbe(url, signal, headers);
    return { status: "ok" };
  } catch {
    return { status: "unreachable" };
  }
};
