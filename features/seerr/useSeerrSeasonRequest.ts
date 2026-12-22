import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import {
  roomForAll,
  roomForOneMore,
  seasonRows,
  selectsAll,
  toggleAllSeasons,
  toggleSeason,
  unrequestedSeasons,
  withinQuota,
} from "@/features/seerr/seasons";
import type { TvDetails } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPublicSettings } from "@/features/seerr/useSeerrPublicSettings";

// Season selection as Seerr's TvRequestModal has it, for phone and TV.
export const useSeerrSeasonRequest = ({
  details,
  enabled,
  opened,
  quotaUserId,
}: {
  details?: TvDetails;
  enabled: boolean;
  // Its seasons start switched on; a new one starts the switches over.
  opened?: { seasons?: number[] | "all" };
  quotaUserId?: number;
}) => {
  const { t } = useTranslation();
  const { seerrApi, seerrUser } = useSeerr();

  const publicSettings = useSeerrPublicSettings();
  const specials = publicSettings?.enableSpecialEpisodes === true;
  const partial = publicSettings?.partialRequestsEnabled !== false;

  const rows = useMemo(
    () => (enabled && details ? seasonRows(details, { specials }) : []),
    [enabled, details, specials],
  );
  const unrequested = useMemo(
    () => (enabled && details ? unrequestedSeasons(details, { specials }) : []),
    [enabled, details, specials],
  );
  const [selected, setSelected] = useState<number[]>([]);

  useEffect(() => {
    // A show of one season has nothing to choose.
    const initial = opened?.seasons ?? (rows.length === 1 ? "all" : []);
    setSelected(
      initial === "all"
        ? unrequested
        : initial.filter((season) => unrequested.includes(season)),
    );
  }, [opened, rows, unrequested]);

  const { data: quota, isLoading: quotaLoading } = useQuery({
    queryKey: ["seerr", "quota", quotaUserId],
    queryFn: async () => seerrApi?.userQuota(quotaUserId!),
    enabled: enabled && !!seerrApi && quotaUserId !== undefined,
  });
  const tvQuota = quota?.tv;
  const limited = !!tvQuota?.limit;
  // A server that only takes whole series needs a quota for all of them.
  const overLimit =
    limited && !partial && unrequested.length > (tvQuota?.remaining ?? 0);
  // Seasons chosen before another user was picked in Request as can exceed
  // that user's quota.
  const overQuota = enabled && partial && !withinQuota(selected, tvQuota);
  const remaining =
    overLimit || overQuota ? 0 : (tvQuota?.remaining ?? 0) - selected.length;

  const selecting = selectsAll(selected, unrequested);

  return {
    specials,
    partial,
    rows,
    unrequested,
    selected,
    toggle: (seasonNumber: number) =>
      setSelected((current) =>
        toggleSeason(current, seasonNumber, unrequested, tvQuota),
      ),
    toggleAll: () =>
      setSelected((current) => toggleAllSeasons(current, unrequested, tvQuota)),
    selecting,
    canToggleAll: !selecting || roomForAll(unrequested, tvQuota),
    roomForOneMore: roomForOneMore(selected, tvQuota),
    tvQuota,
    limited,
    overLimit,
    overQuota,
    remaining,
    approvedAutomatically:
      enabled &&
      unrequested.length > 0 &&
      !overLimit &&
      hasPermission(
        [
          Permission.MANAGE_REQUESTS,
          Permission.AUTO_APPROVE,
          Permission.AUTO_APPROVE_TV,
        ],
        seerrUser?.permissions ?? 0,
        { type: "or" },
      ),
    // A server that only takes whole series gets every season left.
    seasons: [...(partial ? selected : unrequested)].sort((a, b) => a - b),
    label:
      unrequested.length === 0
        ? t("seerr.already_requested")
        : !partial
          ? t("seerr.request_button")
          : selected.length === 0
            ? t("seerr.select_seasons")
            : t("seerr.request_n_seasons", { count: selected.length }),
    /** Only the choice of a season is missing. */
    needsSeason: partial && unrequested.length > 0 && selected.length === 0,
    // Seerr would refuse a whole series the remaining quota cannot cover.
    blocked:
      quotaLoading ||
      overLimit ||
      overQuota ||
      unrequested.length === 0 ||
      (partial && selected.length === 0),
  };
};
