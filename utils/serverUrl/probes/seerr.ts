import type { ServerProbe } from "../types";
import { fetchProbe } from "./fetchProbe";

/** The parsed body, or undefined when it is not JSON (a login page). */
const parseJson = (text: string) => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

/** The minimum version is enforced at login, not here. */
export const seerrProbe: ServerProbe = async (url, signal, headers) => {
  let answered: "refused" | "failed" | undefined;
  try {
    const response = await fetchProbe(`${url}/api/v1/status`, signal, headers);
    // Set before the body is read: a 200 that never ends has answered too.
    answered = response.ok || response.status >= 500 ? "failed" : "refused";
    if (!response.ok) return { status: "unreachable", answered };

    const text = await response.text();
    const data = parseJson(text);
    // Android ends a body cut short (aborted, connection lost) with what had
    // arrived, without an error.
    const cutShort =
      data === undefined &&
      !!response.headers.get("content-type")?.includes("json");
    if (signal.aborted || cutShort) return { status: "unreachable", answered };

    const looksLikeSeerr =
      !!data &&
      typeof data === "object" &&
      (typeof data.version === "string" || "commitTag" in data);
    if (!looksLikeSeerr) return { status: "wrong-service" };

    return { status: "ok", meta: { version: data.version } };
  } catch {
    return { status: "unreachable", answered };
  }
};
