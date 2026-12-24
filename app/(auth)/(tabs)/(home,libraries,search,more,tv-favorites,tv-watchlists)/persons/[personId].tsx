import { useLocalSearchParams } from "expo-router";
import { useAtom } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, useWindowDimensions, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Loader } from "@/components/Loader";
import { MoviesTitleHeader } from "@/components/movies/MoviesTitleHeader";
import { OverviewText } from "@/components/OverviewText";
import {
  PARALLAX_HEADER_HEIGHT,
  ParallaxScrollView,
} from "@/components/ParallaxPage";
import { TVActorPage } from "@/components/persons/TVActorPage";
import {
  PERSON_TITLES_PAGE_SIZE,
  usePerson,
} from "@/features/detail/usePerson";
import { InfiniteScrollingCollectionList } from "@/features/home/InfiniteScrollingCollectionList";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

const page: React.FC = () => {
  const local = useLocalSearchParams();
  const { personId } = local as { personId: string };

  if (Platform.isTV) {
    return <TVActorPage personId={personId} />;
  }

  return <MobileActorPage personId={personId} />;
};

const MobileActorPage: React.FC<{ personId: string }> = ({ personId }) => {
  const { t } = useTranslation();

  const [api] = useAtom(apiAtom);
  const { width: windowWidth } = useWindowDimensions();

  const { person: item, isLoading: l1, fetchTitles } = usePerson(personId);

  const backdropUrl = useMemo(
    () =>
      getItemImageUrl(api, item, "backdrop", {
        // The image covers the header, which spans the window.
        width: windowWidth,
        height: PARALLAX_HEADER_HEIGHT,
      }),
    [api, item, windowWidth],
  );

  if (l1)
    return (
      <View className='justify-center items-center h-full'>
        <Loader />
      </View>
    );

  if (!item?.Id) return null;

  return (
    <ParallaxScrollView
      headerImage={
        backdropUrl ? (
          <Image
            source={{
              uri: backdropUrl,
            }}
            style={{
              width: "100%",
              height: "100%",
            }}
          />
        ) : (
          <View
            style={{
              width: "100%",
              height: "100%",
              backgroundColor: "#1a1a1a",
            }}
          />
        )
      }
    >
      <View className='flex flex-col space-y-4 my-4'>
        <View className='px-4 mb-4'>
          <MoviesTitleHeader item={item} className='mb-4' />
          <OverviewText text={item.Overview} />
        </View>

        <InfiniteScrollingCollectionList
          title={t("item_card.appeared_in")}
          queryKey={["actor", "movies", personId]}
          queryFn={fetchTitles}
          pageSize={PERSON_TITLES_PAGE_SIZE}
        />
      </View>
    </ParallaxScrollView>
  );
};

export default page;
