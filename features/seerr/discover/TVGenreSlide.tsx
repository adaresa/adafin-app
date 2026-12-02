import type React from "react";
import { useTranslation } from "react-i18next";
import { genreColorMap } from "@/features/seerr/data";
import { TVSeerrRow } from "@/features/seerr/discover/TVSeerrRow";
import { TVSeerrSlideCard } from "@/features/seerr/tv/TVSeerrSlideCard";
import {
  type DiscoverSlider,
  DiscoverSliderType,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrGenreSliders } from "@/features/seerr/useSeerrDiscoverData";
import useRouter from "@/hooks/useAppRouter";

/**
 * Seerr's movie or series genres row on the TV, as the phone has it (GenreSlide):
 * each genre over a tinted picture, leading to its titles.
 */
export const TVGenreSlide: React.FC<{
  slide: DiscoverSlider;
  isFirstSlide?: boolean;
}> = ({ slide, isFirstSlide = false }) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { seerrApi } = useSeerr();

  const { data } = useSeerrGenreSliders(slide);

  if (!data?.length) return null;

  return (
    <TVSeerrRow
      title={t(
        `search.${DiscoverSliderType[slide.type].toString().toLowerCase()}`,
      )}
      data={data}
      keyExtractor={(item) => item.id.toString()}
      renderItem={(genre, index) => (
        <TVSeerrSlideCard
          title={genre.name}
          contentFit='cover'
          hasTVPreferredFocus={isFirstSlide && index === 0}
          imageUrl={seerrApi?.imageProxy(
            genre.backdrops?.[0],
            `w780_filter(duotone,${genreColorMap[genre.id] ?? genreColorMap[0]})`,
          )}
          onPress={() =>
            router.push({
              pathname: "/(auth)/(tabs)/(search)/seerr/genre/[genreId]",
              params: {
                genreId: String(genre.id),
                type: slide.type,
                name: genre.name,
              },
            })
          }
        />
      )}
    />
  );
};
