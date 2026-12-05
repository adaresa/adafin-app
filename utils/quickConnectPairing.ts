export const stripUrlCredentials = (url: string) =>
  url.replace(/^(https?:\/\/)[^/?#]*@/i, "$1");

export const quickConnectPairingUrl = (
  serverUrl: string,
  code: string,
  serverId?: string,
) => {
  // Anyone in the room can read the QR code, so user:password@ stays out of it.
  let base = stripUrlCredentials(serverUrl);
  while (base.endsWith("/")) base = base.slice(0, -1);
  const params = [`code=${encodeURIComponent(code)}`];
  if (serverId) params.push(`serverId=${encodeURIComponent(serverId)}`);
  return `${base}/web/#/quickconnect?${params.join("&")}`;
};

export type ScannedPairingCode =
  | {
      kind: "quick-connect";
      serverUrl: string;
      code: string;
      serverId?: string;
    }
  /** Older TVs, which expect a password over the network. */
  | { kind: "legacy" };

const QUICK_CONNECT_URL =
  /^(https?:\/\/.+?)\/web\/(?:index\.html)?#\/quickconnect\?(.*)$/i;

const decodeParam = (value: string | undefined) => {
  if (value === undefined) return undefined;
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
};

export const parsePairingCode = (data: string): ScannedPairingCode | null => {
  const match = QUICK_CONNECT_URL.exec(data.trim());
  if (match) {
    const pairs = match[2].split("&").map((pair) => pair.split("="));
    // First match wins, as with URLSearchParams in the web client.
    const param = (name: string) =>
      decodeParam(pairs.find(([key]) => key === name)?.[1]);
    const code = param("code")?.replace(/\s/g, "");
    if (!code) return null;
    const serverId = param("serverId");
    return {
      kind: "quick-connect",
      serverUrl: match[1],
      code,
      ...(serverId ? { serverId } : {}),
    };
  }
  try {
    const parsed = JSON.parse(data);
    if (parsed?.action === "streamyfin-pair") return { kind: "legacy" };
  } catch {
    // Not JSON either.
  }
  return null;
};
