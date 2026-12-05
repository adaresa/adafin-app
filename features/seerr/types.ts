import type { ALWAYS_SENT } from "./corrections";
import type { components, paths } from "./generated/api";

// Aliases onto the generated spec, plus what it cannot express: the numeric
// enums and the measured corrections in `corrections.ts`.

type Body<T> = T extends {
  responses: { 200: { content: { "application/json": infer B } } };
}
  ? B
  : never;

type Schemas = components["schemas"];

type SentKeys<N extends keyof typeof ALWAYS_SENT> =
  (typeof ALWAYS_SENT)[N]["keys"][number];

type Always<T, K extends keyof T> = Omit<T, K> & Required<Pick<T, K>>;

// Ported from seerr-team/seerr@v3.4.1 `server/constants/`, MIT: the spec
// types these as `number`.

export enum MediaStatus {
  UNKNOWN = 1,
  PENDING = 2,
  PROCESSING = 3,
  PARTIALLY_AVAILABLE = 4,
  AVAILABLE = 5,
  BLOCKLISTED = 6,
  DELETED = 7,
}

export enum MediaRequestStatus {
  PENDING = 1,
  APPROVED = 2,
  DECLINED = 3,
  FAILED = 4,
  COMPLETED = 5,
}

export enum MediaType {
  MOVIE = "movie",
  TV = "tv",
}

export enum IssueType {
  VIDEO = 1,
  AUDIO = 2,
  SUBTITLES = 3,
  OTHER = 4,
}

export enum IssueStatus {
  OPEN = 1,
  RESOLVED = 2,
}

export const IssueTypeName: Record<IssueType, string> = {
  [IssueType.AUDIO]: "Audio",
  [IssueType.VIDEO]: "Video",
  [IssueType.SUBTITLES]: "Subtitle",
  [IssueType.OTHER]: "Other",
};

export enum DiscoverSliderType {
  RECENTLY_ADDED = 1,
  RECENT_REQUESTS = 2,
  PLEX_WATCHLIST = 3,
  TRENDING = 4,
  POPULAR_MOVIES = 5,
  MOVIE_GENRES = 6,
  UPCOMING_MOVIES = 7,
  STUDIOS = 8,
  POPULAR_TV = 9,
  TV_GENRES = 10,
  UPCOMING_TV = 11,
  NETWORKS = 12,
  TMDB_MOVIE_KEYWORD = 13,
  TMDB_MOVIE_GENRE = 14,
  TMDB_TV_KEYWORD = 15,
  TMDB_TV_GENRE = 16,
  TMDB_SEARCH = 17,
  TMDB_STUDIO = 18,
  TMDB_NETWORK = 19,
  TMDB_MOVIE_STREAMING_SERVICES = 20,
  TMDB_TV_STREAMING_SERVICES = 21,
}

export enum UserType {
  PLEX = 1,
  LOCAL = 2,
  JELLYFIN = 3,
  EMBY = 4,
}

// The spec types `mediaType` as a plain string; each result narrows it.
export type MovieResult = Omit<
  Schemas["MovieResult"],
  "mediaType" | "mediaInfo"
> & {
  mediaType: MediaType.MOVIE;
  mediaInfo?: MediaInfo;
};
export type TvResult = Always<
  Omit<Schemas["TvResult"], "mediaType" | "mediaInfo"> & {
    mediaType?: MediaType.TV;
    mediaInfo?: MediaInfo;
  },
  SentKeys<"TvResult">
>;
// The spec's person lacks the `name` and `popularity` every search answer
// carries; the contract test compares paths, so it cannot see the gap.
export type PersonResult = Always<
  Omit<Schemas["PersonResult"], "mediaType">,
  SentKeys<"PersonResult">
> & {
  mediaType: "person";
  name: string;
  popularity?: number;
};
// See CORRECTIONS["GET /movie/{movieId}"]: the schema declares 6 of the 25
// properties sent. Every type here nests this corrected shape.
export type MediaInfo = Always<
  Omit<Schemas["MediaInfo"], "requests" | "status"> & {
    status?: MediaStatus;
    requests?: MediaRequest[];
    mediaType?: MediaType;
    imdbId?: string | null;
    status4k?: MediaStatus;
    seasons?: MediaSeason[];
    jellyfinMediaId?: string | null;
    jellyfinMediaId4k?: string | null;
    mediaAddedAt?: string | null;
    serviceId?: number | null;
    serviceId4k?: number | null;
    serviceUrl?: string;
    externalServiceId?: number | null;
    externalServiceId4k?: number | null;
    externalServiceSlug?: string | null;
    externalServiceSlug4k?: string | null;
    ratingKey?: string | null;
    ratingKey4k?: string | null;
    downloadStatus?: DownloadingItem[];
    downloadStatus4k?: DownloadingItem[];
    lastSeasonChange?: string;
    issues?: Issue[];
  },
  SentKeys<"MediaInfo">
>;
export type Episode = Always<Schemas["Episode"], SentKeys<"Episode">>;
export type Cast = Always<Schemas["Cast"], SentKeys<"Cast">>;
type Credits = { cast?: Cast[]; crew?: Schemas["Crew"][] };
// See the `watchProviders` rename in CORRECTIONS["GET /movie/{movieId}"]; the
// spec leaves `flatrate` untyped.
export type WatchProviderRegion = Omit<
  Schemas["WatchProviders"][number],
  "flatrate"
> & {
  flatrate?: Schemas["WatchProviderDetails"][];
};
export type Season = Always<Schemas["Season"], SentKeys<"Season">>;
export type Genre = Schemas["Genre"];
export type Keyword = Schemas["Keyword"];
export type ProductionCompany = Schemas["ProductionCompany"];
export type RelatedVideo = Schemas["RelatedVideo"];
// `status` is sent but missing from the schema; not captured, since capturing
// it would file an issue.
export type Issue = Schemas["Issue"] & { status?: IssueStatus };
export type IssueComment = Schemas["IssueComment"];
// See CORRECTIONS["GET /request"]: a request no service has picked up yet
// carries nulls where the schema promises values.
export type MediaRequest = Always<
  Omit<
    Schemas["MediaRequest"],
    | "media"
    | "requestedBy"
    | "modifiedBy"
    | "profileId"
    | "rootFolder"
    | "serverId"
  > & {
    media?: MediaInfo;
    requestedBy?: User;
    modifiedBy?: User | string | null;
    profileId?: number | null;
    rootFolder?: string | null;
    serverId?: number | null;
    profileName?: string;
    type?: MediaType;
    tags?: number[];
    seasons?: SeasonRequest[];
    seasonCount?: number;
    isAutoRequest?: boolean;
    languageProfileId?: number | null;
  },
  SentKeys<"MediaRequest">
>;
export type PageInfo = Schemas["PageInfo"];
/** See CORRECTIONS["GET /person/{personId}"]. */
export type PersonDetails = Always<
  Schemas["PersonDetails"],
  SentKeys<"PersonDetails">
> & {
  birthday?: string | null;
};
export type CreditCast = Schemas["CreditCast"];
export type CreditCrew = Schemas["CreditCrew"];

export type Results = MovieResult | TvResult | PersonResult;

export type SearchResults = Body<paths["/search"]["get"]>;
type CombinedCreditBody = Body<
  paths["/person/{personId}/combined_credits"]["get"]
>;
export type CombinedCredit = Omit<CombinedCreditBody, "cast"> & {
  cast?: PersonCreditCast[];
};
export type GenreSliderItem = Always<
  Body<paths["/discover/genreslider/movie"]["get"]>[number],
  SentKeys<"GenreSliderItem">
>;
export type RequestResultsResponse = Always<
  Omit<Body<paths["/request"]["get"]>, "results"> & {
    results?: MediaRequest[];
  },
  SentKeys<"RequestResultsResponse">
>;
export type MediaResultsResponse = Omit<
  Body<paths["/media"]["get"]>,
  "results"
> & {
  results?: MediaInfo[];
};
export type UserResultsResponse = Omit<
  Body<paths["/user"]["get"]>,
  "results"
> & {
  results?: User[];
};

export type MovieDetails = Always<
  Omit<
    Schemas["MovieDetails"],
    "mediaInfo" | "credits" | "watchProviders" | "releases"
  > & {
    keywords?: Keyword[];
    credits?: Credits;
    watchProviders?: WatchProviderRegion[];
    releases?: { results?: TmdbRelease[] };
  },
  SentKeys<"MovieDetails">
> & {
  mediaInfo?: MediaInfo;
  onUserWatchlist?: boolean;
};

// `numberOfSeason` is a typo in the spec; the server sends `numberOfSeasons`.
export type TvDetails = Always<
  Omit<
    Schemas["TvDetails"],
    "numberOfSeason" | "mediaInfo" | "seasons" | "credits" | "watchProviders"
  > & {
    seasons?: Season[];
    credits?: Credits;
    watchProviders?: WatchProviderRegion[];
  },
  SentKeys<"TvDetails">
> & {
  mediaInfo?: MediaInfo;
  numberOfSeasons?: number;
  onUserWatchlist?: boolean;
  relatedVideos?: RelatedVideo[];
};

export type SeasonWithEpisodes = Omit<Schemas["Season"], "episodes"> & {
  episodes?: Episode[];
  externalIds?: { tvdbId?: number; tvrageId?: number };
};

export type RTRating = Body<paths["/movie/{movieId}/ratings"]["get"]> & {
  audienceRating?: string;
  audienceScore?: number;
};

// One schema, two serialisations: the signed-in user, and other users with
// `email` and the tokens stripped. What they do not share is optional.
export type User = Always<
  Omit<
    Schemas["User"],
    "email" | "username" | "plexUsername" | "plexToken" | "jellyfinAuthToken"
  > & {
    email?: string;
    username?: string | null;
    plexUsername?: string | null;
    displayName?: string;
    jellyfinUserId?: string;
    jellyfinUsername?: string;
    plexId?: number | null;
    avatarETag?: string | null;
    avatarVersion?: string | null;
    movieQuotaDays?: number | null;
    movieQuotaLimit?: number | null;
    tvQuotaDays?: number | null;
    tvQuotaLimit?: number | null;
    recoveryLinkExpirationDate?: string | null;
    warnings?: string[];
    settings?: Schemas["UserSettings"] | null;
  },
  SentKeys<"User">
>;

export type DiscoverSlider = Schemas["DiscoverSlider"] & {
  order?: number;
  createdAt?: string;
  updatedAt?: string;
};

// The route serves only what a client needs to pick a service, none of the
// credentials the schema promises.
export interface ServiceCommonServer {
  id: number;
  name: string;
  is4k: boolean;
  isDefault: boolean;
  activeDirectory?: string;
  activeProfileId?: number;
  activeTags?: number[];
  activeAnimeDirectory?: string;
  activeAnimeProfileId?: number;
  activeAnimeLanguageProfileId?: number;
  activeLanguageProfileId?: number;
  activeAnimeTags?: number[];
}

// Read off Seerr's `server/routes/service.ts`; the spec declares a single
// profile and no folders or tags.
export interface ServiceCommonServerWithDetails {
  server: ServiceCommonServer;
  profiles: QualityProfile[];
  rootFolders: RootFolder[];
  // Sonarr 3 only; null on Sonarr 4.
  languageProfiles?: { id: number; name: string }[] | null;
  tags: ServarrTag[];
}

// Ported from seerr-team/seerr@v3.4.1, MIT: shapes no response schema covers.

export interface MediaRequestBody {
  mediaType: MediaType;
  mediaId: number;
  tvdbId?: number;
  seasons?: number[] | "all";
  is4k?: boolean;
  serverId?: number;
  profileId?: number;
  profileName?: string;
  rootFolder?: string;
  languageProfileId?: number;
  userId?: number;
  tags?: number[];
}

export interface QualityProfile {
  id: number;
  name: string;
}

export interface RootFolder {
  id: number;
  path: string;
  // Missing when Servarr cannot read the folder.
  freeSpace?: number;
  totalSpace: number;
}

export interface ServarrTag {
  id: number;
  label: string;
}

// The library's season (availability), not TMDB's.
export interface MediaSeason {
  id: number;
  seasonNumber: number;
  status: MediaStatus;
  status4k: MediaStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SeasonRequest {
  id: number;
  seasonNumber: number;
  status: MediaRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface DownloadingItem {
  mediaType: MediaType;
  externalId: number;
  size: number;
  sizeLeft: number;
  status: string;
  timeLeft: string;
  estimatedCompletionTime: string;
  title: string;
  downloadId: string;
  episode?: {
    seasonNumber: number;
    episodeNumber: number;
    absoluteEpisodeNumber: number;
    id: number;
  };
}

export type PersonCreditCast = Always<
  Omit<
    NonNullable<CombinedCreditBody["cast"]>[number],
    "mediaType" | "mediaInfo"
  > & {
    mediaType?: MediaType;
    mediaInfo?: MediaInfo;
  },
  SentKeys<"PersonCreditCast">
>;

// Seerr's type inherits a `rating` TMDB does not send here.
export interface TmdbRelease {
  iso_3166_1: string;
  release_dates: {
    certification: string;
    iso_639_1?: string;
    note?: string;
    release_date: string;
    type: number;
  }[];
}

// The spec declares two of the public settings.
export type PublicSettings = Schemas["PublicSettings"] & {
  cacheImages?: boolean;
  enableSpecialEpisodes?: boolean;
  partialRequestsEnabled?: boolean;
};

// `remaining` only comes with a limit.
export type QuotaResponse = Body<paths["/user/{userId}/quota"]["get"]>;
