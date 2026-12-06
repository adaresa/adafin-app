import { useTranslation } from "react-i18next";
import { aspect } from "@/design/space";
import { requestDate } from "@/features/search/myRequests";
import { ResultRow } from "@/features/search/ResultRow";
import { StatusPill } from "@/features/search/StatusPill";
import { mediaLabel, spoken } from "@/utils/media/format";
import type { ManhwaRequest } from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import { useCover, useStanding } from "./queries";
import { PILL_TONE } from "./state";

/**
 * One of the user's manhwa requests, as Your requests lists Seerr's: cover,
 * title, when it was asked for and where it stands. Once Read has the series
 * a tap opens it; before that, the request sheet.
 */
export function ManhwaRequestRow({
  request,
  onOpen,
  onOpenSeries,
}: {
  request: ManhwaRequest;
  onOpen: (target: ManhwaRequestTarget) => void;
  onOpenSeries: (seriesId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const standingOf = useStanding();
  const cover = useCover();
  const standing = standingOf({ ...request, tracked: false });
  const status =
    standing.state === "none"
      ? undefined
      : t(`adafin.manhwa_requests.status.${standing.state}`);
  const date = requestDate(
    request.requestedAt * 1000,
    Date.now(),
    i18n.language,
  );
  const requested = date
    ? t("adafin.manhwa_requests.requested_on", { date })
    : undefined;
  const kind = mediaLabel(t, "manhwa");
  return (
    <ResultRow
      title={request.title}
      detail={[kind, requested].filter(Boolean).join(" · ")}
      icon='manhwa'
      image={{ ...cover(request.id), aspect: aspect.poster, fit: "fill" }}
      trailing={
        standing.state === "none" ? undefined : (
          <StatusPill state={PILL_TONE[standing.state]} label={status} />
        )
      }
      onPress={() =>
        standing.seriesId
          ? onOpenSeries(standing.seriesId)
          : onOpen({ id: request.id, title: request.title })
      }
      accessibilityLabel={spoken(request.title, kind, requested, status)}
      testID={`manhwa-request-${request.id}`}
    />
  );
}
