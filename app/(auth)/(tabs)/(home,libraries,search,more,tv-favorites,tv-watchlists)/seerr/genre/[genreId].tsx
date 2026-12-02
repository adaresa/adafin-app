import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { Platform } from "react-native";
import { Text } from "@/components/common/Text";
import SeerrPoster from "@/components/posters/SeerrPoster";
import { SEERR_BACKDROP_SIZE } from "@/constants/Seerr";
import { textShadowStyle } from "@/features/seerr/discover/GenericSlideCard";
import ParallaxSlideShow from "@/features/seerr/ParallaxSlideShow";
import { TVSeerrTitlesHeading } from "@/features/seerr/tv/TVSeerrTitlesHeading";
import { TVSeerrTitlesPage } from "@/features/seerr/tv/TVSeerrTitlesPage";
import { DiscoverSliderType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrDiscoverTitles } from "@/features/seerr/useSeerrDiscoverTitles";

export default function SeerrGenrePage() {
  const local = useLocalSearchParams();
  const { genreId, name, type } = local as unknown as {
    genreId: string;
    name: string;
    type: DiscoverSliderType;
  };
  // The phone's page scrolls posters no remote can reach.
  if (Platform.isTV)
    return (
      <TVSeerrTitlesPage
        source={{ kind: "genre", type, id: genreId }}
        heading={<TVSeerrTitlesHeading text={name} />}
      />
    );
  return <MobileGenrePage />;
}

function MobileGenrePage() {
  const local = useLocalSearchParams();
  const { seerrApi } = useSeerr();

  const { genreId, name, type } = local as unknown as {
    genreId: string;
    name: string;
    type: DiscoverSliderType;
  };

  const { titles: flatData, loadMore } = useSeerrDiscoverTitles({
    kind: "genre",
    type,
    id: genreId,
  });

  const backdrops = useMemo(
    () =>
      seerrApi
        ? flatData.map((r) =>
            seerrApi.imageProxy(r.backdropPath, SEERR_BACKDROP_SIZE),
          )
        : [],
    [seerrApi, flatData],
  );

  return (
    <ParallaxSlideShow
      data={flatData}
      images={backdrops}
      listHeader=''
      keyExtractor={(item) => item.id.toString()}
      onEndReached={loadMore}
      logo={
        <Text
          className='text-4xl font-bold text-center bottom-1'
          style={{
            ...textShadowStyle.shadow,
            shadowRadius: 10,
          }}
        >
          {name}
        </Text>
      }
      renderItem={(item, _index) => <SeerrPoster item={item} />}
    />
  );
}
