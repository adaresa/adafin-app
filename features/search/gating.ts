import { MANHWA_REQUESTS_BUILT } from "@/constants/Manhwa";
import type { Capabilities } from "@/utils/capabilities/parse";
import type { SearchScope } from "./model";

export interface SearchOffer {
  seerr: boolean;
  manhwa: boolean;
  manhwaRequests: boolean;
  online: boolean;
  /** No films or shows from outside the library. */
  libraryOnly?: boolean;
}

export interface SearchSections {
  watch: boolean;
  read: boolean;
  /** The chips: All · Movies · Shows, and Manhwa when it is offered. */
  scopes: SearchScope[];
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
    scopes: online
      ? ["all", "movies", "shows", ...(read ? (["manhwa"] as const) : [])]
      : [],
    discover: online && offer.seerr && !offer.libraryOnly,
    addTitles: online && offer.seerr && !offer.libraryOnly,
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
