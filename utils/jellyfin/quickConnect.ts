import type { Api } from "@jellyfin/sdk";
import { getAuthenticationApi } from "@jellyfin/sdk/lib/utils/api";
import axios from "axios";

export const isQuickConnectEnabled = async (api: Api): Promise<boolean> =>
  (await getAuthenticationApi(api).getQuickConnectEnabled()).data === true;

/**
 * Approves a code as the signed-in user: no userId, since naming another user
 * needs elevation. An unknown code and a refused one are different answers.
 */
export const approveQuickConnectCode = async (
  api: Api,
  code: string,
): Promise<"approved" | "unknown-code" | "refused"> => {
  try {
    const { data } = await getAuthenticationApi(api).authorizeQuickConnect({
      code,
    });
    return data ? "approved" : "refused";
  } catch (e) {
    if (axios.isAxiosError(e) && e.response?.status === 404)
      return "unknown-code";
    throw e;
  }
};
