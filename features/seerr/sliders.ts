import isPlainObject from "lodash/isPlainObject";
import sortBy from "lodash/sortBy";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import { canSeeRecentlyAdded } from "./permissions";
import {
  type DiscoverSlider,
  DiscoverSliderType,
  type GenreSliderItem,
} from "./types";

const DRAWN = new Set([
  DiscoverSliderType.RECENTLY_ADDED,
  DiscoverSliderType.RECENT_REQUESTS,
  DiscoverSliderType.TRENDING,
  DiscoverSliderType.POPULAR_MOVIES,
  DiscoverSliderType.MOVIE_GENRES,
  DiscoverSliderType.UPCOMING_MOVIES,
  DiscoverSliderType.STUDIOS,
  DiscoverSliderType.POPULAR_TV,
  DiscoverSliderType.TV_GENRES,
  DiscoverSliderType.UPCOMING_TV,
  DiscoverSliderType.NETWORKS,
]);

// A proxy's login page or the web app can answer 200 with HTML (a string)
// or "", which crashed Discover's render; read either as no sliders.
export const slidersOf = (body: unknown): DiscoverSlider[] =>
  Array.isArray(body) ? body.filter(isPlainObject) : [];

// As slidersOf; an entry without the id and name a card needs is left out.
export const genresOf = (body: unknown): GenreSliderItem[] =>
  Array.isArray(body)
    ? body.filter(
        (item): item is GenreSliderItem =>
          isPlainObject(item) &&
          typeof item.id === "number" &&
          typeof item.name === "string",
      )
    : [];

// A query can outlive the client (signed out mid-retry); React Query fails on
// undefined, so none.
export const loadDiscoverSliders = async (
  api: Pick<SeerrApi, "discoverSettings"> | undefined,
): Promise<DiscoverSlider[]> => (api ? api.discoverSettings() : []);

// slidersOf again: the persisted answer may predate the response check.
export const discoverRows = (
  sliders: unknown,
  permissions: number,
): DiscoverSlider[] =>
  sortBy(
    slidersOf(sliders).filter(
      (slider) =>
        slider.enabled &&
        DRAWN.has(slider.type) &&
        (slider.type !== DiscoverSliderType.RECENTLY_ADDED ||
          canSeeRecentlyAdded(permissions)),
    ),
    "order",
  );
