import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  COMING_UP_DAYS,
  COMING_UP_PARALLEL,
  COMING_UP_REQUESTS,
  COMING_UP_RETRY_MS,
  COMING_UP_STALE_MS,
} from "@/constants/ComingUp";
import { titleOf } from "@/features/seerr/media";
import {
  isLiveRequest,
  nextRelease,
  type Release,
  requestedSeasons,
} from "@/features/seerr/release";
import {
  type MediaRequest,
  MediaType,
  type RequestResultsResponse,
} from "@/features/seerr/types";
import { Endpoints, type SeerrApi, useSeerr } from "@/features/seerr/useSeerr";
import { useAppActive } from "@/hooks/useAppActive";
import { airDayOffset, localDayKey } from "@/utils/upcomingEpisodes";
import { requestTitle } from "./myRequests";
import { requestRowState } from "./requestStatus";
import { fetchSeerrDetails, seerrDetailsKey } from "./useSearchData";

export interface ComingUpTitle {
  key: string;
  title: string;
  release: Release;
}

interface ComingUpAnswer {
  titles: ComingUpTitle[];
  /** False when Seerr could not tell about some of them. */
  complete: boolean;
}

export interface AskedTitle {
  mediaType: MediaType;
  tmdbId: number;
  seasons: number[];
}

/** The titles that can still bring something: a film that is here can't. */
export const titlesToAsk = (
  requests: readonly MediaRequest[],
): AskedTitle[] => {
  const byTitle = new Map<string, MediaRequest[]>();
  for (const request of requests) {
    const which = requestTitle(request);
    if (!which || !isLiveRequest(request)) continue;
    if (
      which.mediaType === MediaType.MOVIE &&
      requestRowState(request) === "available"
    ) {
      continue;
    }
    const key = `${which.mediaType}:${which.tmdbId}`;
    byTitle.set(key, [...(byTitle.get(key) ?? []), request]);
  }
  return [...byTitle.values()].flatMap((asked) => {
    const which = requestTitle(asked[0]);
    return which ? [{ ...which, seasons: requestedSeasons(asked) }] : [];
  });
};

/** What comes out from today to two weeks on, soonest first. */
export const soonest = (
  titles: readonly ComingUpTitle[] | undefined,
  now: Date,
): ComingUpTitle[] =>
  (titles ?? [])
    .filter(({ release }) => {
      const offset = airDayOffset(release.day, now);
      return offset >= 0 && offset <= COMING_UP_DAYS;
    })
    .sort((a, b) => a.release.day.localeCompare(b.release.day));

const inTurns = async <T, R>(
  items: readonly T[],
  parallel: number,
  ask: (item: T) => Promise<R>,
): Promise<R[]> => {
  const answers: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      answers[index] = await ask(items[index]);
    }
  };
  await Promise.all(Array.from({ length: parallel }, worker));
  return answers;
};

const fetchNewestRequests = async (
  api: SeerrApi,
  userId: number,
  signal: AbortSignal,
): Promise<MediaRequest[]> => {
  const { data } = await api.axios.get<RequestResultsResponse>(
    Endpoints.API_V1 + Endpoints.REQUEST,
    {
      params: {
        take: COMING_UP_REQUESTS,
        skip: 0,
        filter: "all",
        sort: "added",
        requestedBy: userId,
      },
      signal,
    },
  );
  return (data?.results ?? []) as MediaRequest[];
};

/** What the user asked for that comes out within two weeks. */
export const useComingUp = (enabled: boolean): ComingUpTitle[] => {
  const { seerrApi, seerrUser, seerrRegion } = useSeerr();
  const queryClient = useQueryClient();
  const userId = seerrUser?.id;
  const active = useAppActive();
  const queryKey = [
    // Its own family, kept on disk: the line is there at launch rather than
    // pushing the page down later, and playback, which refreshes Home's, says
    // nothing about release dates.
    "coming-up",
    "seerr",
    seerrApi?.axios.defaults.baseURL,
    userId,
    seerrRegion,
  ];
  const { data } = useQuery<ComingUpAnswer>({
    queryKey,
    queryFn: async ({ signal }) => {
      const requests = await fetchNewestRequests(seerrApi!, userId!, signal);
      const earlier = queryClient.getQueryData<ComingUpAnswer>(queryKey);
      const asked = titlesToAsk(requests);
      let missed = 0;
      const found = await inTurns(
        asked,
        COMING_UP_PARALLEL,
        async ({
          mediaType,
          tmdbId,
          seasons,
        }): Promise<ComingUpTitle | undefined> => {
          const key = `${mediaType}:${tmdbId}`;
          // One title Seerr can't tell about never hides the others, and keeps
          // what it said before.
          const details = await queryClient
            .fetchQuery({
              queryKey: seerrDetailsKey(mediaType, tmdbId),
              queryFn: () => fetchSeerrDetails(seerrApi!, mediaType, tmdbId),
              staleTime: COMING_UP_STALE_MS,
              retry: false,
            })
            .catch(() => undefined);
          if (!details) {
            missed++;
            return earlier?.titles.find((title) => title.key === key);
          }
          const release = nextRelease(details, mediaType, {
            region: seerrRegion,
            seasons,
          });
          const title = titleOf(details);
          return release && title ? { key, title, release } : undefined;
        },
      );
      return {
        titles: found.filter((title) => title !== undefined),
        complete: missed === 0,
      };
    },
    // Back in the app, an answer gone stale is asked again and the day read anew.
    enabled: enabled && active && Boolean(seerrApi) && userId !== undefined,
    staleTime: (query) =>
      query.state.data?.complete === false
        ? COMING_UP_RETRY_MS
        : COMING_UP_STALE_MS,
    retry: 1,
  });
  const signedIn = Boolean(seerrApi);
  const today = localDayKey(new Date());
  // Sorted again when the day turns.
  return useMemo(
    () => (signedIn ? soonest(data?.titles, new Date()) : []),
    [data, signedIn, today],
  );
};
