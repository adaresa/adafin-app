import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import FavoritesPage from "@/app/(auth)/(tabs)/(more)/favorites/index";
import FavoritesSeeAllPage from "@/app/(auth)/(tabs)/(more)/favorites/see-all";
import WatchlistsPage from "@/app/(auth)/(tabs)/(more)/watchlists/index";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import useRouter from "@/hooks/useAppRouter";
import { useStreamystatsEnabled } from "@/hooks/useWatchlists";

/**
 * The Favorites and Watchlists pages of the hidden More tab group, shown in
 * the Watch tab, whose chips open them. Each sets the header More's layout
 * gives it, since Watch's layout knows nothing of them.
 */
const pageHeader = (title: string) => ({
  headerShown: !Platform.isTV,
  headerTitle: title,
  headerBlurEffect: "none" as const,
  headerTransparent: Platform.OS === "ios",
  headerShadowVisible: false,
});

export function FavoritesInWatch() {
  const { t } = useTranslation();
  return (
    <>
      <Stack.Screen options={pageHeader(t("tabs.favorites"))} />
      <FavoritesPage />
    </>
  );
}

/** Sets its own title from the route's params, as in More. */
export function FavoritesSeeAllInWatch() {
  return <FavoritesSeeAllPage />;
}

export function WatchlistsInWatch() {
  const { t } = useTranslation();
  const router = useRouter();
  const streamystatsEnabled = useStreamystatsEnabled();
  return (
    <>
      <Stack.Screen
        options={{
          ...pageHeader(t("watchlists.title")),
          headerRight: streamystatsEnabled
            ? () => (
                <HeaderButton
                  onPress={() => router.push("/watchlists/create")}
                  accessibilityRole='button'
                  accessibilityLabel={t("watchlists.create_new")}
                >
                  <HeaderIcon name='add' />
                </HeaderButton>
              )
            : undefined,
        }}
      />
      <WatchlistsPage />
    </>
  );
}
