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

// More's pages shown in the Watch tab set their own header: Watch's layout
// knows nothing of them.
const pageHeader = {
  headerShown: !Platform.isTV,
  headerBlurEffect: "none" as const,
  headerTransparent: Platform.OS === "ios",
  headerShadowVisible: false,
};

export function FavoritesInWatch() {
  const { t } = useTranslation();
  return (
    <>
      {/* The page draws its title, and sets the bar's (`useBarTitle`). */}
      <Stack.Screen options={{ ...pageHeader, title: t("tabs.favorites") }} />
      <FavoritesPage />
    </>
  );
}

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
          ...pageHeader,
          headerTitle: t("watchlists.title"),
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
