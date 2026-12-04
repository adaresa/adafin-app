import { AxiosError, type AxiosResponse } from "axios";

/**
 * Jellyfin always sends Items, so a 200 without a list is a portal or proxy
 * page. Thrown as an AxiosError with the response, so the query keeps its
 * data and the reporting can describe the answer.
 */
export const queryResultItems = <T>(
  response: AxiosResponse<{ Items?: T[] | null } | null>,
): T[] => {
  // Read as unknown: the type says what Jellyfin sends, not what came.
  const items: unknown = (response.data as { Items?: unknown } | null)?.Items;
  if (Array.isArray(items)) return items as T[];
  throw new AxiosError(
    "Response has no Items list",
    AxiosError.ERR_BAD_RESPONSE,
    response.config,
    response.request,
    response,
  );
};
