import { useLocalSearchParams } from "expo-router";
import { useMemo } from "react";
import { Platform } from "react-native";
import { Image } from "@/components/common/ServerImage";
import SeerrPoster from "@/components/posters/SeerrPoster";
import { SEERR_BACKDROP_SIZE } from "@/constants/Seerr";
import { COMPANY_LOGO_IMAGE_FILTER } from "@/features/seerr/data";
import ParallaxSlideShow from "@/features/seerr/ParallaxSlideShow";
import { TVSeerrTitlesHeading } from "@/features/seerr/tv/TVSeerrTitlesHeading";
import { TVSeerrTitlesPage } from "@/features/seerr/tv/TVSeerrTitlesPage";
import {
  DiscoverSliderType,
  type MovieResult,
  type TvResult,
} from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrDiscoverTitles } from "@/features/seerr/useSeerrDiscoverTitles";

export default function SeerrCompanyPage() {
  const local = useLocalSearchParams();
  const { companyId, name, image, type } = local as unknown as {
    companyId: string;
    name: string;
    image: string;
    type: DiscoverSliderType;
  };
  // The phone's page scrolls posters no remote can reach.
  if (Platform.isTV)
    return (
      <TVSeerrTitlesPage
        source={{ kind: "company", type, id: companyId }}
        heading={<TVSeerrTitlesHeading text={name} logo={image} />}
      />
    );
  return <MobileCompanyPage />;
}

function MobileCompanyPage() {
  const local = useLocalSearchParams();
  const { seerrApi } = useSeerr();

  const { companyId, image, type } = local as unknown as {
    companyId: string;
    name: string;
    image: string;
    type: DiscoverSliderType; //This gets converted to a string because it's a url param
  };

  const {
    titles: flatData,
    loadMore,
    isLoading,
  } = useSeerrDiscoverTitles({ kind: "company", type, id: companyId });

  const backdrops = useMemo(
    () =>
      seerrApi
        ? flatData.map((r) =>
            seerrApi.imageProxy(
              (r as TvResult | MovieResult).backdropPath,
              SEERR_BACKDROP_SIZE,
            ),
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
      isLoading={isLoading}
      logo={
        <Image
          id={companyId}
          key={companyId}
          className='bottom-1 w-1/2'
          source={{
            uri: seerrApi?.imageProxy(image, COMPANY_LOGO_IMAGE_FILTER),
          }}
          cachePolicy={"memory-disk"}
          contentFit='contain'
          style={{
            aspectRatio: "4/3",
          }}
        />
      }
      renderItem={(item, _index) => <SeerrPoster item={item} />}
    />
  );
}
