import type React from "react";
import { useTranslation } from "react-i18next";
import { TVSeerrRow } from "@/features/seerr/discover/TVSeerrRow";
import { TVRequestCard } from "@/features/seerr/tv/TVRequestCard";
import {
  type DiscoverSlider,
  DiscoverSliderType,
} from "@/features/seerr/types";
import { useSeerrRecentRequests } from "@/features/seerr/useSeerrDiscoverData";
import useRouter from "@/hooks/useAppRouter";

export const TVRecentRequestsSlide: React.FC<{
  slide: DiscoverSlider;
}> = ({ slide }) => {
  const { t } = useTranslation();
  const router = useRouter();
  const open = (id: number, mediaType: string) =>
    router.push({
      pathname: "/(auth)/(tabs)/(search)/seerr/page",
      params: { id: String(id), mediaType },
    });

  const { data: requests } = useSeerrRecentRequests();

  if (!requests?.results.length) return null;

  return (
    <TVSeerrRow
      title={t(
        `search.${DiscoverSliderType[slide.type].toString().toLowerCase()}`,
      )}
      data={requests.results}
      keyExtractor={(item) => item.id.toString()}
      renderItem={(item) => <TVRequestCard request={item} onPress={open} />}
    />
  );
};
