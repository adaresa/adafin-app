import { useMemo } from "react";
import { hasPermission, Permission } from "@/features/seerr/permissions";
import { canRequest } from "@/features/seerr/requests";
import type {
  MovieDetails,
  MovieResult,
  PersonCreditCast,
  TvDetails,
  TvResult,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

export const useSeerrCanRequest = (
  item?: MovieResult | TvResult | MovieDetails | TvDetails | PersonCreditCast,
) => {
  const { seerrUser } = useSeerr();

  const canRequestItem = useMemo(
    () => !!seerrUser && canRequest(item, seerrUser.permissions),
    [item, seerrUser],
  );

  const hasAdvancedRequestPermission = useMemo(() => {
    if (!seerrUser) return false;

    return hasPermission(
      [Permission.REQUEST_ADVANCED, Permission.MANAGE_REQUESTS],
      seerrUser.permissions,
      { type: "or" },
    );
  }, [seerrUser]);

  return [canRequestItem, hasAdvancedRequestPermission];
};
