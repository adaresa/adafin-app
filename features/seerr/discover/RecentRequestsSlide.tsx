import type React from "react";
import type { ViewProps } from "react-native";
import { RequestCard } from "@/features/seerr/discover/RequestCard";
import Slide, { type SlideProps } from "@/features/seerr/discover/Slide";
import type { MediaRequest } from "@/features/seerr/types";
import { useSeerrRecentRequests } from "@/features/seerr/useSeerrDiscoverData";

/**
 * Seerr's recent requests row (RecentRequestsSlider): the ten requests added
 * last, each as Seerr's request card.
 */
const RecentRequestsSlide: React.FC<SlideProps & ViewProps> = ({
  slide,
  ...props
}) => {
  const { data: requests } = useSeerrRecentRequests();

  return (
    requests &&
    requests.results.length > 0 && (
      <Slide
        {...props}
        slide={slide}
        data={requests.results}
        keyExtractor={(item) => item.id.toString()}
        renderItem={(item: MediaRequest) => <RequestCard request={item} />}
      />
    )
  );
};

export default RecentRequestsSlide;
