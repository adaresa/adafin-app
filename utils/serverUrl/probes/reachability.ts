import axios from "axios";
import type { ServerProbe } from "../types";

/**
 * For services without an unauthenticated health endpoint: any response, even
 * 4xx, picks https vs http. It cannot detect a wrong service.
 */
export const reachabilityProbe: ServerProbe = async (url, signal, headers) => {
  try {
    await axios.get(url, {
      signal,
      timeout: 8000,
      validateStatus: () => true, // any status = the server answered
      headers,
    });
    return { status: "ok" };
  } catch (error) {
    if ((error as { response?: unknown })?.response) return { status: "ok" };
    return { status: "unreachable" };
  }
};
