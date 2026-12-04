import type { TFunction } from "i18next";

// The seasons switched on are already taken off `remaining`.
export const quotaFill = (limit?: number, remaining?: number): number => {
  if (!limit) return 0;
  const used = (limit - (remaining ?? 0)) / limit;
  return Math.min(1, Math.max(0, used));
};

// 0 days: Seerr filters no date, so every request ever made counts.
export const quotaPeriod = (
  days?: number,
): "total" | "daily" | "days" | undefined => {
  if (days === undefined) return undefined;
  if (days === 0) return "total";
  return days === 1 ? "daily" : "days";
};

export const seasonQuotaText = (
  t: TFunction,
  {
    remaining,
    limit,
    days,
    overLimit,
  }: { remaining: number; limit?: number; days?: number; overLimit?: number },
): { status: string; period?: string; required?: string } => {
  const period = quotaPeriod(days);
  return {
    status:
      overLimit !== undefined
        ? t("seerr.quota.not_enough_season_requests")
        : remaining <= 0
          ? t("seerr.quota.no_season_requests_remaining")
          : t("seerr.quota.season_requests_remaining", { count: remaining }),
    period:
      limit === undefined || !period
        ? undefined
        : period === "total"
          ? t("seerr.quota.season_limit_total", { count: limit })
          : period === "daily"
            ? t("seerr.quota.season_limit_daily", { count: limit })
            : t("seerr.quota.season_limit", { count: limit, days }),
    required:
      overLimit === undefined
        ? undefined
        : t("seerr.quota.required_season_requests", { count: overLimit }),
  };
};
