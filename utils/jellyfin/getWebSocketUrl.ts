import { isHttpUrl } from "@/utils/serverUrl/candidates";

/**
 * @returns null when `basePath` is not http(s): a throw here, near the root of
 * the provider tree, would take the app down at launch.
 */
export const getWebSocketUrl = (
  basePath: string,
  accessToken: string,
  deviceId: string,
): string | null => {
  if (!isHttpUrl(basePath)) return null;

  const url = new URL(basePath);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = `${url.pathname.replace(/\/$/, "")}/socket`;
  url.searchParams.set("ApiKey", accessToken);
  url.searchParams.set("deviceId", deviceId);
  return url.toString();
};
