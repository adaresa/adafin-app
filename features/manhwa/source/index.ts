/**
 * The manhwa source the server's capabilities pick: api 2 (the Adafin
 * plugin) when offered, else api 1 (the bridge). `parse.ts` has already
 * chosen the highest API this app speaks; this only builds it.
 */
import type { Api } from "@jellyfin/sdk";
import type { ManhwaFeature } from "@/utils/capabilities/parse";
import { api1Source } from "./api1";
import { api2Source } from "./api2";
import type { ManhwaSource } from "./types";

export type { ManhwaSource, OpenSessionOptions } from "./types";

export const createManhwaSource = (
  feature: ManhwaFeature,
  { api, deviceId }: { api: Api; deviceId: () => string },
): ManhwaSource =>
  feature.api === 2 ? api2Source(feature, api) : api1Source(feature, deviceId);
