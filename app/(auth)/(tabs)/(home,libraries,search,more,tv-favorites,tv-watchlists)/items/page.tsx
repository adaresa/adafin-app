import { ItemFields } from "@jellyfin/sdk/lib/generated-client/models";
import { useLocalSearchParams } from "expo-router";
import type React from "react";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { DetailLoadFailed } from "@/features/detail/DetailLoadFailed";
import { DetailSkeleton } from "@/features/detail/DetailSkeleton";
import { DetailItemContent } from "@/features/detail/video/DetailItemContent";
import { useItemQuery } from "@/hooks/useItemQuery";
import { OfflineModeProvider } from "@/providers/OfflineModeProvider";

// Only there on a TV: phones don't load its focus handling.
const TVMessage = Platform.isTV
  ? require("@/components/tv/TVMessage").TVMessage
  : null;
const TVDetailSkeleton = Platform.isTV
  ? require("@/features/detail/tv/TVDetailPage").TVDetailSkeleton
  : null;

const Page: React.FC = () => {
  const { id } = useLocalSearchParams() as { id: string };
  const { t } = useTranslation();

  const { offline } = useLocalSearchParams() as { offline?: string };
  const isOffline = offline === "true";

  // No media sources in the first fetch: slow on some plugins (Gelato).
  const {
    data: item,
    isError,
    isFetching,
    isLoading,
    refetch,
  } = useItemQuery(
    id,
    isOffline,
    undefined,
    [
      ItemFields.MediaSources,
      ItemFields.MediaSourceCount,
      ItemFields.MediaStreams,
    ],
    { startFromLists: true },
  );

  // Preload the item with full media sources in the background, never cached.
  const { data: itemWithSources } = useItemQuery(id, isOffline, undefined, [], {
    gcTime: 0,
  });

  const opacity = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => {
    return {
      opacity: opacity.value,
    };
  });

  useEffect(() => {
    if (item) {
      opacity.value = withTiming(0, { duration: 150 });
    } else {
      opacity.value = withTiming(1, { duration: 150 });
    }
  }, [item, opacity]);

  // An answer without the item: it was deleted, or this user may not see it.
  const gone = !isOffline && item === null && !isFetching;
  // A failed refetch keeps the page it already drew.
  if (!item && (isError || gone)) {
    if (!Platform.isTV) {
      return <DetailLoadFailed onRetry={() => void refetch()} />;
    }
    return (
      <TVMessage
        title={t("item_card.could_not_load_item")}
        message={t("adafin.detail.load_failed_message")}
        action={{
          label: t("home.retry"),
          icon: "restart",
          hasTVPreferredFocus: true,
          onPress: () => void refetch(),
        }}
      />
    );
  }

  return (
    <OfflineModeProvider isOffline={isOffline}>
      <View className='flex flex-1 relative'>
        <DetailItemContent
          item={item}
          itemWithSources={itemWithSources}
          isLoading={isLoading}
        />

        {!item && (
          <Animated.View
            pointerEvents={"none"}
            style={[animatedStyle]}
            className='absolute top-0 left-0 flex flex-col items-start h-screen w-screen z-50 bg-black'
          >
            {TVDetailSkeleton ? <TVDetailSkeleton /> : <DetailSkeleton />}
          </Animated.View>
        )}
      </View>
    </OfflineModeProvider>
  );
};

export default Page;
