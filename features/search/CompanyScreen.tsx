import { useLocalSearchParams } from "expo-router";
import { MediaType } from "@/features/seerr/types";
import { companyMediaOf } from "./genres";
import { SeerrBrowse } from "./SeerrBrowse";

/** A studio's films or a network's shows from Seerr. */
export function CompanyScreen() {
  const params = useLocalSearchParams<{
    companyId: string;
    name?: string;
    type?: string;
  }>();
  const media = companyMediaOf(params.type);
  return (
    <SeerrBrowse
      name={params.name ?? ""}
      media={media}
      scope={
        media === MediaType.TV
          ? { network: params.companyId }
          : { studio: params.companyId }
      }
    />
  );
}
