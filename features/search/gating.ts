import { MANHWA_REQUESTS_BUILT } from "@/constants/Manhwa";
import type { Capabilities } from "@/utils/capabilities/parse";

export interface SearchOffer {
  seerr: boolean;
  manhwa: boolean;
  manhwaRequests: boolean;
  online: boolean;
}

export interface SearchSections {
  watch: boolean;
  read: boolean;
  /** The All · Watch · Read chips: only when there are two to choose. */
  scopes: boolean;
  discover: boolean;
  addTitles: boolean;
  addManhwa: boolean;
  yourRequests: boolean;
  /** Offline: only downloads can be searched. */
  downloadsOnly: boolean;
}

export const searchSections = (offer: SearchOffer): SearchSections => {
  const { online } = offer;
  const read = online && offer.manhwa;
  return {
    watch: online,
    read,
    scopes: read,
    discover: online && offer.seerr,
    addTitles: online && offer.seerr,
    addManhwa: online && offer.manhwa && offer.manhwaRequests,
    yourRequests: online && (offer.seerr || offer.manhwaRequests),
    downloadsOnly: !online,
  };
};

// Both the server flag and this build's flow, so neither side alone shows
// anything new.
export const manhwaRequestsOn = (
  capabilities: Pick<Capabilities, "manhwaRequests"> | undefined,
  built: boolean = MANHWA_REQUESTS_BUILT,
): boolean => built && Boolean(capabilities?.manhwaRequests);
