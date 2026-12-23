import React, { useMemo } from "react";
import { View } from "react-native";
import { networks, studios } from "@/features/seerr/data";
import { discoverRows } from "@/features/seerr/sliders";
import type { DiscoverSlider } from "@/features/seerr/types";
import { DiscoverSliderType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { TVCompanySlide } from "./TVCompanySlide";
import { TVDiscoverSlide } from "./TVDiscoverSlide";
import { TVGenreSlide } from "./TVGenreSlide";
import { TVRecentlyAddedSlide } from "./TVRecentlyAddedSlide";
import { TVRecentRequestsSlide } from "./TVRecentRequestsSlide";

interface TVDiscoverProps {
  sliders?: DiscoverSlider[];
}

export const TVDiscover: React.FC<TVDiscoverProps> = ({ sliders }) => {
  const { seerrUser } = useSeerr();
  const sortedSliders = useMemo(
    () => discoverRows(sliders, seerrUser?.permissions ?? 0),
    [sliders, seerrUser],
  );

  if (sortedSliders.length === 0) return null;

  return (
    <View>
      {sortedSliders.map((slide) => {
        switch (slide.type) {
          case DiscoverSliderType.RECENTLY_ADDED:
            return <TVRecentlyAddedSlide key={slide.id} slide={slide} />;
          case DiscoverSliderType.RECENT_REQUESTS:
            return <TVRecentRequestsSlide key={slide.id} slide={slide} />;
          case DiscoverSliderType.NETWORKS:
            return (
              <TVCompanySlide key={slide.id} slide={slide} data={networks} />
            );
          case DiscoverSliderType.STUDIOS:
            return (
              <TVCompanySlide key={slide.id} slide={slide} data={studios} />
            );
          case DiscoverSliderType.MOVIE_GENRES:
          case DiscoverSliderType.TV_GENRES:
            return <TVGenreSlide key={slide.id} slide={slide} />;
          case DiscoverSliderType.TRENDING:
          case DiscoverSliderType.POPULAR_MOVIES:
          case DiscoverSliderType.UPCOMING_MOVIES:
          case DiscoverSliderType.POPULAR_TV:
          case DiscoverSliderType.UPCOMING_TV:
            return <TVDiscoverSlide key={slide.id} slide={slide} />;
          default:
            return null;
        }
      })}
    </View>
  );
};
