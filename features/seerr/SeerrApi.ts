import axios, {
  type AxiosError,
  type AxiosInstance,
  type AxiosResponse,
} from "axios";
import inRange from "lodash/inRange";
import { Image as NativeImage } from "react-native";
import {
  SEERR_COOKIES_STORAGE_KEY,
  SEERR_USER_STORAGE_KEY,
} from "@/constants/Seerr";
import type { Results, User as SeerrUser } from "@/features/seerr/types";
import { storage } from "@/utils/mmkv";
import "@/augmentations";
import { t } from "i18next";
import { atom } from "jotai";
import { toast } from "sonner-native";
import { settleSeerrFailure } from "@/features/seerr/errorReporting";
import { episodeStillUrl, tmdbImageUrl } from "@/features/seerr/images";
import { seerrRelay } from "@/features/seerr/relay";
import { endsSeerrSession } from "@/features/seerr/requestFlow";
import { seerrQueryString } from "@/features/seerr/search";
import { rememberSeerrSession } from "@/features/seerr/session";
import { genresOf, slidersOf } from "@/features/seerr/sliders";
import type {
  CombinedCredit,
  DiscoverSlider,
  GenreSliderItem,
  Issue,
  MediaRequest,
  MediaRequestBody,
  MovieDetails,
  PersonDetails,
  PublicSettings,
  QuotaResponse,
  RequestResultsResponse,
  RTRating,
  SeasonWithEpisodes,
  ServiceCommonServer,
  ServiceCommonServerWithDetails,
  TvDetails,
  UserResultsResponse,
} from "@/features/seerr/types";
import { IssueStatus, type IssueType } from "@/features/seerr/types";
import { writeErrorLog, writeToLog } from "@/utils/log";
import { isVersionBelow } from "@/utils/serverUrl/semver";
import { store } from "@/utils/store";

interface SearchParams {
  query: string;
  page: number;
}

interface SearchResults {
  page: number;
  totalPages: number;
  totalResults: number;
  results: Results[];
}

// Our own placeholder: the server's has been renamed across versions, and an
// unknown name answers with its HTML page, a broken image.
export const POSTER_PLACEHOLDER =
  NativeImage.resolveAssetSource(
    require("@/assets/images/seerr-poster-placeholder.png"),
  )?.uri ?? "";

const AUTH_ME = "/auth/me";

export const seerrUserAtom = atom(
  storage.get<SeerrUser>(SEERR_USER_STORAGE_KEY),
);

/** Counts the sessions that ended by themselves in a browser, for SeerrAutoLogin. */
export const seerrLapsesAtom = atom(0);

const clearSeerrStorageData = () => {
  storage.remove(SEERR_USER_STORAGE_KEY);
  storage.remove(SEERR_COOKIES_STORAGE_KEY);
};

// A request keeps the count it left with: an answer from before the last
// sign-out belongs to a session that is gone, and must not touch storage.
// On the config itself, as axios can hand the answer back with a copy of it.
let signOuts = 0;
const signOutsWhenAsked = Symbol("signOutsWhenAsked");
type AskedConfig = { [signOutsWhenAsked]?: number };

const outlivedItsSession = (config: object | undefined): boolean => {
  const asked = (config as AskedConfig | undefined)?.[signOutsWhenAsked];
  return asked !== undefined && asked < signOuts;
};

/** The user signing out. A late sign-in is dropped with `forget()`, which ends no session. */
export const endSeerrSession = () => {
  signOuts += 1;
  clearSeerrStorageData();
  seerrRelay?.forget();
};

/**
 * A browser's session that ended by itself: without its user, SeerrAutoLogin
 * signs in again. The relay's cookies stay, as that sign-in may have set them.
 */
const endRelayedSession = () => {
  signOuts += 1;
  clearSeerrStorageData();
  store.set(seerrUserAtom, undefined);
  store.set(seerrLapsesAtom, (count) => count + 1);
};

const storeSeerrCookies = (
  { config }: AxiosResponse,
  setCookie: string[] | undefined,
) => {
  if (outlivedItsSession(config)) return;
  storage.setAny(
    SEERR_COOKIES_STORAGE_KEY,
    setCookie?.flatMap((c) => c.split("; ")) ?? [],
  );
};

export enum Endpoints {
  STATUS = "/status",
  API_V1 = "/api/v1",
  SEARCH = "/search",
  REQUEST = "/request",
  PERSON = "/person",
  COMBINED_CREDITS = "/combined_credits",
  MOVIE = "/movie",
  RATINGS = "/ratings",
  ISSUE = "/issue",
  USER = "/user",
  SERVICE = "/service",
  TV = "/tv",
  SETTINGS = "/settings",
  PUBLIC = "/public",
  QUOTA = "/quota",
  NETWORK = "/network",
  STUDIO = "/studio",
  GENRE_SLIDER = "/genreslider",
  DISCOVER = "/discover",
  DISCOVER_TRENDING = `${DISCOVER}/trending`,
  DISCOVER_MOVIES = `${DISCOVER}/movies`,
  DISCOVER_TV = DISCOVER + TV,
  DISCOVER_TV_NETWORK = DISCOVER + TV + NETWORK,
  DISCOVER_MOVIES_STUDIO = `${DISCOVER}${MOVIE}s${STUDIO}`,
  AUTH_JELLYFIN = "/auth/jellyfin",
  AUTH_JELLYFIN_QUICK_CONNECT_INITIATE = `${AUTH_JELLYFIN}/quickconnect/initiate`,
  AUTH_JELLYFIN_QUICK_CONNECT_AUTHENTICATE = `${AUTH_JELLYFIN}/quickconnect/authenticate`,
  USER_JELLYFIN = `${USER}/jellyfin`,
}

export type DiscoverEndpoint =
  | Endpoints.DISCOVER_TV_NETWORK
  | Endpoints.DISCOVER_TRENDING
  | Endpoints.DISCOVER_MOVIES
  | Endpoints.DISCOVER_TV;

export type TestResult =
  | {
      isValid: true;
      requiresPass: boolean;
    }
  | {
      isValid: false;
    };

const truncateForLog = (value: unknown): string | undefined => {
  if (value === null || value === undefined) return undefined;
  try {
    const text = typeof value === "string" ? value : JSON.stringify(value);
    return text.slice(0, 500);
  } catch {
    return String(value).slice(0, 500);
  }
};

export class SeerrApi {
  axios: AxiosInstance;
  /** Seerr's own address, where its pictures are. */
  private url: string;
  /** Taken once: a sign-in that outlives its account must not go on as the next. */
  private relayHeaders = seerrRelay?.headers();
  private customHeaders: Record<string, string>;
  private apiKey?: string;
  // API-key calls act as the key's owner; requests carry this id instead.
  actAsUserId?: number;
  cacheImages = false;

  constructor(
    baseUrl: string,
    customHeaders?: Record<string, string>,
    apiKey?: string,
  ) {
    this.url = baseUrl;
    this.axios = axios.create({
      baseURL: seerrRelay?.baseUrl ?? baseUrl,
      withCredentials: true,
      withXSRFToken: true,
      xsrfHeaderName: "XSRF-TOKEN",
    });
    this.customHeaders = customHeaders ?? {};
    // A relay knows its user, and passes no key on.
    this.apiKey = seerrRelay ? undefined : apiKey;

    this.setInterceptors();
  }

  // `quiet`: a background check must not toast over the home screen.
  async test({ quiet = false }: { quiet?: boolean } = {}): Promise<TestResult> {
    const user = storage.get<SeerrUser>(SEERR_USER_STORAGE_KEY);
    const cookies = storage.get<string[]>(SEERR_COOKIES_STORAGE_KEY);

    if (user && cookies) {
      return Promise.resolve({
        isValid: true,
        requiresPass: false,
      });
    }

    return await this.axios
      .get(Endpoints.API_V1 + Endpoints.STATUS)
      .then((response) => {
        const { status, headers, data } = response;
        if (inRange(status, 200, 299)) {
          if (data.version && isVersionBelow(data.version, "2.0.0")) {
            writeErrorLog(
              `Seerr version ${data.version} is below the required 2.0.0`,
            );
            if (!quiet) {
              toast.error(t("seerr.toasts.seerr_does_not_meet_requirements"));
            }
            // Not a throw: the catch would add a second, misleading toast.
            return {
              isValid: false,
              requiresPass: false,
            };
          }

          storeSeerrCookies(response, headers["set-cookie"]);
          return {
            isValid: true,
            requiresPass: true,
          };
        }
        if (!quiet) toast.error(t("seerr.toasts.seerr_test_failed"));
        writeErrorLog(
          `Seerr returned a ${status} for url:\n${response.config.url}`,
          response.data,
        );
        return {
          isValid: false,
          requiresPass: false,
        };
      })
      .catch((e) => {
        const msg = t("seerr.toasts.failed_to_test_seerr_server_url");
        if (!quiet) toast.error(msg);
        console.error(msg, e);
        return {
          isValid: false,
          requiresPass: false,
        };
      });
  }

  async login(username: string, password: string): Promise<SeerrUser> {
    return this.axios
      ?.post<SeerrUser>(Endpoints.API_V1 + Endpoints.AUTH_JELLYFIN, {
        username,
        password,
        email: username,
      })
      .then((response) => {
        const user = response?.data;
        if (!user) throw Error("Login failed");
        this.remember(user);
        return user;
      });
  }

  // Needs the admin API key; 404s on Seerr servers that predate the route.
  async loginWithApiKey(jellyfinUserId: string): Promise<SeerrUser> {
    return this.axios
      .get<SeerrUser>(
        `${Endpoints.API_V1}${Endpoints.USER_JELLYFIN}/${jellyfinUserId}`,
      )
      .then(({ data }) => {
        if (!data) throw Error("Login failed");
        storage.setAny(SEERR_USER_STORAGE_KEY, data);
        return data;
      });
  }

  // A GET for the CSRF cookie, which a client that only POSTs never gets; the
  // response interceptor stores it.
  async prime(): Promise<void> {
    await this.axios.get(Endpoints.API_V1 + Endpoints.STATUS);
  }

  // Undefined only on a 404 (Seerr before 3.4.0 has no route); a server that
  // is down, or a 200 without a code, still throws.
  async initiateQuickConnect(): Promise<
    { code: string; secret: string } | undefined
  > {
    try {
      const { data } = await this.axios.post<{ code: string; secret: string }>(
        Endpoints.API_V1 + Endpoints.AUTH_JELLYFIN_QUICK_CONNECT_INITIATE,
      );
      if (data?.code && data?.secret) return data;
      throw new Error("Quick Connect initiate returned no code or secret");
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 404) return undefined;
      throw e;
    }
  }

  // Not stored here: the user may have logged out or switched account during
  // the flow, so the caller decides whether the session still belongs to them.
  async authenticateQuickConnect(secret: string): Promise<SeerrUser> {
    const { data } = await this.axios.post<SeerrUser>(
      Endpoints.API_V1 + Endpoints.AUTH_JELLYFIN_QUICK_CONNECT_AUTHENTICATE,
      { secret },
    );
    if (!data) throw Error("Login failed");
    return data;
  }

  remember(user: SeerrUser) {
    rememberSeerrSession(storage, user);
  }

  forget() {
    clearSeerrStorageData();
    seerrRelay?.forget();
  }

  // A non-list body is logged: the one trace of a proxy answering for Seerr.
  async discoverSettings(): Promise<DiscoverSlider[]> {
    const { data } = await this.axios.get<unknown>(
      Endpoints.API_V1 + Endpoints.SETTINGS + Endpoints.DISCOVER,
    );
    if (!Array.isArray(data)) {
      writeToLog(
        "WARN",
        "Seerr discover settings are not a list",
        truncateForLog(data),
      );
    }
    return slidersOf(data);
  }

  async discover(
    endpoint: DiscoverEndpoint | string,
    params: any,
  ): Promise<SearchResults> {
    return this.axios
      ?.get<SearchResults>(Endpoints.API_V1 + endpoint, { params })
      .then(({ data }) => data);
  }

  async getGenreSliders(
    endpoint: Endpoints.TV | Endpoints.MOVIE,
    params: any = undefined,
  ): Promise<GenreSliderItem[]> {
    const { data } = await this.axios.get<unknown>(
      Endpoints.API_V1 + Endpoints.DISCOVER + Endpoints.GENRE_SLIDER + endpoint,
      { params },
    );
    if (!Array.isArray(data)) {
      writeToLog(
        "WARN",
        "Seerr genre sliders are not a list",
        truncateForLog(data),
      );
    }
    return genresOf(data);
  }

  async publicSettings(): Promise<PublicSettings | undefined> {
    return this.axios
      ?.get<PublicSettings>(
        `${Endpoints.API_V1}${Endpoints.SETTINGS}${Endpoints.PUBLIC}`,
      )
      .then(({ data }) => data);
  }

  // Another user's quota takes Manage Users and Manage Requests.
  async userQuota(userId: number): Promise<QuotaResponse | undefined> {
    return this.axios
      ?.get<QuotaResponse>(
        `${Endpoints.API_V1}${Endpoints.USER}/${userId}${Endpoints.QUOTA}`,
      )
      .then(({ data }) => data);
  }

  async search(params: SearchParams): Promise<SearchResults> {
    // Written by hand: axios would send a space as "+", which Seerr refuses.
    return this.axios
      ?.get<SearchResults>(
        `${Endpoints.API_V1}${Endpoints.SEARCH}?${seerrQueryString({ ...params })}`,
      )
      .then(({ data }) => data);
  }

  async request(request: MediaRequestBody): Promise<MediaRequest> {
    const body =
      this.apiKey && this.actAsUserId != null && request.userId == null
        ? { ...request, userId: this.actAsUserId }
        : request;
    return this.axios
      ?.post<MediaRequest>(Endpoints.API_V1 + Endpoints.REQUEST, body)
      .then(({ data }) => data);
  }

  async getRequest(id: number): Promise<MediaRequest> {
    return this.axios
      ?.get<MediaRequest>(`${Endpoints.API_V1 + Endpoints.REQUEST}/${id}`)
      .then(({ data }) => data);
  }

  async approveRequest(requestId: number): Promise<MediaRequest> {
    return this.axios
      ?.post<MediaRequest>(
        `${Endpoints.API_V1 + Endpoints.REQUEST}/${requestId}/approve`,
      )
      .then(({ data }) => data);
  }

  async declineRequest(requestId: number): Promise<MediaRequest> {
    return this.axios
      ?.post<MediaRequest>(
        `${Endpoints.API_V1 + Endpoints.REQUEST}/${requestId}/decline`,
      )
      .then(({ data }) => data);
  }

  /** A user may delete their own request while it is pending; a manager any. */
  async deleteRequest(requestId: number): Promise<void> {
    await this.axios.delete(
      `${Endpoints.API_V1 + Endpoints.REQUEST}/${requestId}`,
    );
  }

  async requests(
    // Seerr's recent requests row: the ones added last.
    params = {
      filter: "all",
      take: 10,
      sort: "added",
      skip: 0,
    },
  ): Promise<RequestResultsResponse> {
    return this.axios
      ?.get<RequestResultsResponse>(Endpoints.API_V1 + Endpoints.REQUEST, {
        params,
      })
      .then(({ data }) => data);
  }

  async movieDetails(id: number) {
    return this.axios
      ?.get<MovieDetails>(`${Endpoints.API_V1 + Endpoints.MOVIE}/${id}`)
      .then(({ data }) => data);
  }

  async personDetails(id: number | string): Promise<PersonDetails> {
    return this.axios
      ?.get<PersonDetails>(`${Endpoints.API_V1 + Endpoints.PERSON}/${id}`)
      .then(({ data }) => data);
  }

  async personCombinedCredits(id: number | string): Promise<CombinedCredit> {
    return this.axios
      ?.get<CombinedCredit>(
        `${
          Endpoints.API_V1 + Endpoints.PERSON
        }/${id}${Endpoints.COMBINED_CREDITS}`,
      )
      .then(({ data }) => data);
  }

  async movieRatings(id: number) {
    return this.axios
      ?.get<RTRating>(
        `${Endpoints.API_V1}${Endpoints.MOVIE}/${id}${Endpoints.RATINGS}`,
      )
      .then(({ data }) => data);
  }

  async tvDetails(id: number) {
    return this.axios
      ?.get<TvDetails>(`${Endpoints.API_V1}${Endpoints.TV}/${id}`)
      .then(({ data }) => data);
  }

  async tvRatings(id: number) {
    return this.axios
      ?.get<RTRating>(
        `${Endpoints.API_V1}${Endpoints.TV}/${id}${Endpoints.RATINGS}`,
      )
      .then(({ data }) => data);
  }

  async tvSeason(id: number, seasonId: number) {
    return this.axios
      ?.get<SeasonWithEpisodes>(
        `${Endpoints.API_V1}${Endpoints.TV}/${id}/season/${seasonId}`,
      )
      .then(({ data }) => data);
  }

  async user(params: any) {
    return this.axios
      ?.get<UserResultsResponse>(`${Endpoints.API_V1}${Endpoints.USER}`, {
        params,
      })
      .then(({ data }) => data.results);
  }

  imageProxy(path: string | null | undefined, size: string) {
    return (
      tmdbImageUrl(this.url, path, size, this.cacheImages) ?? POSTER_PLACEHOLDER
    );
  }

  withImageCache(): SeerrApi {
    const api = new SeerrApi(this.url, this.customHeaders, this.apiKey);
    api.actAsUserId = this.actAsUserId;
    api.cacheImages = true;
    return api;
  }

  episodeStill(still: string | null | undefined) {
    return episodeStillUrl(this.url, still, this.cacheImages);
  }

  async submitIssue(mediaId: number, issueType: IssueType, message: string) {
    return this.axios
      ?.post<Issue>(Endpoints.API_V1 + Endpoints.ISSUE, {
        mediaId,
        issueType,
        message,
      })
      .then((response) => {
        const issue = response.data;

        if (issue.status === IssueStatus.OPEN) {
          toast.success(t("seerr.toasts.issue_submitted"));
        }
        return issue;
      });
  }

  async service(type: "radarr" | "sonarr") {
    return this.axios
      ?.get<ServiceCommonServer[]>(
        `${Endpoints.API_V1 + Endpoints.SERVICE}/${type}`,
      )
      .then(({ data }) => data);
  }

  async serviceDetails(type: "radarr" | "sonarr", id: number) {
    return this.axios
      ?.get<ServiceCommonServerWithDetails>(
        `${Endpoints.API_V1 + Endpoints.SERVICE}/${type}/${id}`,
      )
      .then(({ data }) => data);
  }

  // Unanswered counts as known.
  private knowsSession(): Promise<boolean> {
    return this.axios.get(Endpoints.API_V1 + AUTH_ME).then(
      () => true,
      (error: AxiosError) => !error.response,
    );
  }

  /** The page's token has changed since: whoever made this client has left. */
  private outlivedItsAccount(): boolean {
    return (
      seerrRelay?.headers().Authorization !== this.relayHeaders?.Authorization
    );
  }

  private setInterceptors() {
    this.axios.interceptors.response.use(
      async (response) => {
        const cookies = response.headers["set-cookie"];
        if (cookies) storeSeerrCookies(response, cookies);
        return response;
      },
      async (error: AxiosError) => {
        const status = error.response?.status;
        const path = error.config?.url?.split("?")[0];
        if (error.response) {
          // Expected answers and retries are marked, so React Query's error
          // handler does not report what this one passed over.
          settleSeerrFailure(error, () =>
            writeErrorLog("Seerr response error", error),
          );
        } else {
          // Routine when away from the server: a warning.
          writeToLog("WARN", `Seerr unreachable: ${error.toString()}`);
        }
        if (error.response) {
          // Truncated: a proxy's HTML page must not bloat the log blob.
          writeToLog(
            "DEBUG",
            "Seerr response body",
            truncateForLog(error.response.data),
          );
        }
        // Only a refused read ends the session (a request past the quota is a
        // 403 too), and only once /auth/me agrees: right after a sign-in Seerr
        // can refuse reads while it still saves the session.
        const current = () =>
          !outlivedItsSession(error.config) && !this.outlivedItsAccount();
        const refused =
          current() &&
          endsSeerrSession(status, error.config?.method, path) &&
          (path?.endsWith(AUTH_ME) || !(await this.knowsSession()));
        if (!seerrRelay) {
          if (refused) clearSeerrStorageData();
        } else if ((refused || status === 401) && current()) {
          // A browser drops the cookie when it runs out: a 401 to Seerr.
          endRelayedSession();
        }
        return Promise.reject(error);
      },
    );

    this.axios.interceptors.request.use(
      async (config) => {
        (config as AskedConfig)[signOutsWhenAsked] = signOuts;
        // set() normalizes the name, so a differently-cased duplicate is not sent.
        for (const [key, value] of Object.entries({
          ...this.customHeaders,
          ...this.relayHeaders,
        })) {
          config.headers.set(key, value);
        }

        if (this.apiKey) {
          config.headers.set("X-Api-Key", this.apiKey);
        }

        const cookies = storage.get<string[]>(SEERR_COOKIES_STORAGE_KEY);
        if (cookies) {
          const headerName = this.axios.defaults.xsrfHeaderName!;
          const xsrfToken = cookies
            .find((c) => c.includes(headerName))
            ?.split(`${headerName}=`)?.[1];
          if (xsrfToken) {
            config.headers[headerName] = xsrfToken;
          }
        }
        return config;
      },
      (error) => {
        writeErrorLog("Seerr request setup failed", error);
        return Promise.reject(error);
      },
    );
  }
}
