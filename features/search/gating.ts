/**
 * What Search shows for what the server offers (design brief §2.2, §7): a
 * plain Jellyfin gets Watch's results and nothing else, never an empty
 * section (§1, no dead ends). Pure, so every combination is tested.
 */

import type { Capabilities } from "@/adafin/capabilities/parse";
import { MANHWA_REQUESTS_BUILT } from "@/adafin/constants";

export interface SearchOffer {
  /** Signed in to Seerr (the advertised or configured one). */
  seerr: boolean;
  /** The bridge offers manhwa to this profile, and its session is ready. */
  manhwa: boolean;
  /** Manhwa requests are offered and this build has the flow. */
  manhwaRequests: boolean;
  /** The device reaches the server. */
  online: boolean;
}

export interface SearchSections {
  /** Library results for films, shows and episodes. */
  watch: boolean;
  /** The bridge's manhwa series. */
  read: boolean;
  /** The All · Watch · Read chips: only when there are two to choose. */
  scopes: boolean;
  /** Seerr's trending, popular and upcoming rows, with nothing typed. */
  discover: boolean;
  /** "Not in your library — Request", for films and shows. */
  addTitles: boolean;
  /** "Request a series" from the server's manhwa catalogue. */
  addManhwa: boolean;
  /** The user's requests and their status. */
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

/**
 * Whether manhwa requests are on: the server offers them at an API this app
 * speaks (`parse.ts`), and this build has the flow. Both, so a server that
 * turns the flag on before the app has the screens shows nothing new, and
 * an app that has them shows nothing on a server without the flag. Read's +
 * follows this too.
 */
export const manhwaRequestsOn = (
  capabilities: Pick<Capabilities, "manhwaRequests"> | undefined,
  built: boolean = MANHWA_REQUESTS_BUILT,
): boolean => built && Boolean(capabilities?.manhwaRequests);
