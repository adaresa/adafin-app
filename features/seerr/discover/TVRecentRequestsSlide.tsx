import type React from "react";
import { useTranslation } from "react-i18next";
import { TVSeerrRow } from "@/features/seerr/discover/TVSeerrRow";
import { TVRequestCard } from "@/features/seerr/tv/TVRequestCard";
import {
  type DiscoverSlider,
  DiscoverSliderType,
} from "@/features/seerr/types";
import { useSeerrRecentRequests } from "@/features/seerr/useSeerrDiscoverData";

/**
 * Seerr's recent requests row (RecentRequestsSlider) on the TV, as the phone
 * has it: the ten requests added last, each as Seerr's request card.
 */
export const TVRecentRequestsSlide: React.FC<{
  slide: DiscoverSlider;
  isFirstSlide?: boolean;
}> = ({ slide, isFirstSlide = false }) => {
  const { t } = useTranslation();

  const { data: requests } = useSeerrRecentRequests();

  if (!requests?.results.length) return null;

  return (
    <TVSeerrRow
      title={t(
        `search.${DiscoverSliderType[slide.type].toString().toLowerCase()}`,
      )}
      data={requests.results}
      keyExtractor={(item) => item.id.toString()}
      renderItem={(item, index) => (
        <TVRequestCard
          request={item}
          hasTVPreferredFocus={isFirstSlide && index === 0}
        />
      )}
    />
  );
};
