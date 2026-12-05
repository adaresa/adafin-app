import axios from "axios";
import type { ServerProbe } from "../types";

/** The minimum version is enforced at login, not here. */
export const seerrProbe: ServerProbe = async (url, signal, headers) => {
  try {
    const { status, data } = await axios.get(`${url}/api/v1/status`, {
      signal,
      timeout: 8000, // backstop; the resolver aborts via signal first
      headers,
    });

    if (status < 200 || status >= 300) return { status: "unreachable" };

    const looksLikeSeerr =
      !!data &&
      typeof data === "object" &&
      (typeof data.version === "string" || "commitTag" in data);
    if (!looksLikeSeerr) return { status: "wrong-service" };

    return { status: "ok", meta: { version: data.version } };
  } catch {
    return { status: "unreachable" };
  }
};
