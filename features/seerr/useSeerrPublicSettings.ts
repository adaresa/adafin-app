import { useQuery } from "@tanstack/react-query";
import type { PublicSettings } from "@/features/seerr/types";
import { seerrPublicSettingsQuery, useSeerr } from "@/features/seerr/useSeerr";

/**
 * What the Seerr server makes public, for the settings its request modal
 * reads: whether it shows the specials and takes a series a season at a time.
 * Undefined until it is known, and then Seerr's defaults apply.
 */
export const useSeerrPublicSettings = (): PublicSettings | undefined => {
  const { seerrApi } = useSeerr();

  const { data } = useQuery(seerrPublicSettingsQuery(seerrApi));

  return data ?? undefined;
};
