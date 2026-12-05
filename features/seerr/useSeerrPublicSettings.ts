import { useQuery } from "@tanstack/react-query";
import type { PublicSettings } from "@/features/seerr/types";
import { seerrPublicSettingsQuery, useSeerr } from "@/features/seerr/useSeerr";

// Undefined until known; Seerr's defaults apply meanwhile.
export const useSeerrPublicSettings = (): PublicSettings | undefined => {
  const { seerrApi } = useSeerr();

  const { data } = useQuery(seerrPublicSettingsQuery(seerrApi));

  return data ?? undefined;
};
