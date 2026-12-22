import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet } from "react-native";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { Favorites } from "@/features/home/Favorites";
import { Favorites as TVFavorites } from "@/features/home/Favorites.tv";
import { PAGE_TITLE_TOP, useBarTitle } from "@/features/shell/useBarTitle";
import { useInvalidatePlaybackProgressCache } from "@/hooks/useRevalidatePlaybackProgressCache";
import { PullRefreshControl } from "@/modules/pull-refresh";

function PhoneFavoritesPage() {
  const { t } = useTranslation();
  const invalidateCache = useInvalidatePlaybackProgressCache();

  const [loading, setLoading] = useState(false);
  const refetch = useCallback(async () => {
    setLoading(true);
    await invalidateCache();
    setLoading(false);
  }, []);
  const insets = useSafeAreaInsets();
  const onScroll = useBarTitle(t("tabs.favorites"));

  return (
    <Animated.ScrollView
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={styles.screen}
      nestedScrollEnabled
      contentInsetAdjustmentBehavior='automatic'
      refreshControl={
        <PullRefreshControl
          refreshing={loading}
          onRefresh={refetch}
          tintColor={tide.text}
          colors={[tide.text]}
        />
      }
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: 24,
      }}
    >
      <TideText
        variant='largeTitle'
        accessibilityRole='header'
        style={styles.title}
      >
        {t("tabs.favorites")}
      </TideText>
      <Favorites />
    </Animated.ScrollView>
  );
}

export default function FavoritesPage() {
  return Platform.isTV ? <TVFavorites /> : <PhoneFavoritesPage />;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  title: { paddingTop: PAGE_TITLE_TOP, paddingHorizontal: layout.screenMargin },
});
