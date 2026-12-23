import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { refusalMessage } from "@/features/seerr/requestFlow";
import type { MediaRequest, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

const isGone = (error: unknown): boolean =>
  (error as { response?: { status?: number } })?.response?.status === 404;

/** Takes waiting requests for a title back. Resolves to what went wrong, in words. */
export function useCancelRequests({
  mediaType,
  tmdbId,
}: {
  mediaType: MediaType;
  tmdbId: number;
}) {
  const { t } = useTranslation();
  const { seerrApi, refreshAfterRequest } = useSeerr();
  const [busy, setBusy] = useState(false);

  const cancel = useCallback(
    async (requests: readonly MediaRequest[]): Promise<string | undefined> => {
      if (!seerrApi) return undefined;
      setBusy(true);
      let problem: string | undefined;
      try {
        for (const request of requests) {
          await seerrApi.deleteRequest(request.id).catch((error: unknown) => {
            // Deleted elsewhere in the meantime: what was asked for.
            if (!isGone(error)) throw error;
          });
        }
      } catch (error) {
        // Approved in the meantime, most likely: the refresh below shows it.
        const reason = refusalMessage(error);
        problem = reason
          ? t("adafin.search.cancel_refused", { reason })
          : t("adafin.search.cancel_failed");
      }
      // Waited for, so the button never comes back for a request that is gone.
      await refreshAfterRequest({ mediaType, mediaId: tmdbId }).catch(() => {});
      setBusy(false);
      return problem;
    },
    [seerrApi, refreshAfterRequest, mediaType, tmdbId, t],
  );

  return { cancel, busy };
}
