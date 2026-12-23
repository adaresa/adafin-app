import { useTranslation } from "react-i18next";
import { TVStatusPill } from "@/components/tv/TVStatusPill";
import {
  type RequestState,
  requestTone,
} from "@/features/search/requestStatus";
import type { SeasonBadge, SeasonRow } from "@/features/seerr/seasons";

const SEASON_STATES: Partial<Record<SeasonBadge, RequestState>> = {
  pending: "requested",
  requested: "approved",
  partially_available: "partial",
  available: "available",
};

/** Where a season stands, in the words a title's request uses; none for one nobody asked for. */
export const seasonRequestState = ({
  badge,
}: Pick<SeasonRow, "badge">): RequestState | undefined =>
  badge && SEASON_STATES[badge];

export function TVRequestStatus({ state }: { state: RequestState }) {
  const { t } = useTranslation();
  return (
    <TVStatusPill
      tone={requestTone(state)}
      label={t(`adafin.search.status.${state}`)}
    />
  );
}
