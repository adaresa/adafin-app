import { CAPABILITIES_TIMEOUT_MS } from "@/constants/Capabilities";
import { getJellyfinHeaders } from "@/utils/customHeaders";
import { writeToLog } from "@/utils/log";
import { store } from "@/utils/store";
import { recordCapabilitiesAtom } from "./atoms";
import {
  type CapabilitiesOutcome,
  capabilitiesUrl,
  classifyCapabilitiesResponse,
  serverKey,
} from "./parse";

type Fetch = typeof fetch;

/**
 * Asks a server for its capabilities. Public, no credentials: only the
 * gateway headers the user configured for this server (Cloudflare Access and
 * friends), without which the request would never reach it.
 */
export const fetchCapabilities = async (
  serverUrl: string,
  fetchImpl: Fetch = fetch,
): Promise<CapabilitiesOutcome> => {
  const url = capabilitiesUrl(serverUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CAPABILITIES_TIMEOUT_MS);
  try {
    const response = await fetchImpl(url, {
      headers: { ...getJellyfinHeaders(serverUrl), Accept: "application/json" },
      credentials: "omit",
      signal: controller.signal,
    });
    return classifyCapabilitiesResponse(
      { status: response.status, body: await response.text() },
      url,
    );
  } catch {
    return { kind: "transient" };
  } finally {
    clearTimeout(timeout);
  }
};

const inFlight = new Map<string, Promise<CapabilitiesOutcome>>();

/**
 * Fetches and records the capabilities of `serverUrl`. Concurrent calls for
 * one server share a request.
 */
export const refreshCapabilities = (
  serverUrl: string,
  fetchImpl: Fetch = fetch,
): Promise<CapabilitiesOutcome> => {
  const key = serverKey(serverUrl);
  const running = inFlight.get(key);
  if (running) return running;

  const request = fetchCapabilities(serverUrl, fetchImpl)
    .then((outcome) => {
      if (outcome.kind === "transient") {
        writeToLog("WARN", "Adafin capabilities unavailable; kept the last");
      }
      store.set(recordCapabilitiesAtom, { serverUrl, outcome });
      return outcome;
    })
    .finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
};
