import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";
import { userViewsQuery } from "@/features/home/useHomeFeed";
import { FLOATING_BAR_CLEARANCE } from "@/features/shell/floatingTabBarLayout";
import { useMiniBarsSpace } from "@/features/shell/miniBars";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { isShelfLibrary } from "./useWatchData";
import { WatchGrid } from "./WatchGrid";

// The floating tab bar (iOS's, and Android's `FloatingTabBar`) draws over a tab root.
export const BOTTOM_CLEARANCE =
  Platform.OS === "ios" ? 96 : FLOATING_BAR_CLEARANCE;
// A pushed page: on Android it already ends where the bar begins (`useTabStackScreenOptions`).
const GRID_CLEARANCE = Platform.OS === "ios" ? BOTTOM_CLEARANCE : 24;

export function WatchLibraryScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  const { libraryId } = useLocalSearchParams<{ libraryId: string }>();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id ?? undefined;
  const views = useQuery({
    ...userViewsQuery(api, userId),
    enabled: Boolean(api && userId),
  });
  const library = views.data?.find((view) => view.Id === libraryId);

  return (
    <View style={styles.screen}>
      <Stack.Screen
        options={{
          // In a browser the title scrolls away with the grid (`WatchGrid.web.tsx`).
          headerShown: Platform.OS !== "web",
          headerTitle: library?.Name ?? "",
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
        }}
      />
      {library && isShelfLibrary(library) ? (
        <WatchGrid
          library={library}
          bottomInset={
            GRID_CLEARANCE +
            miniBars +
            (Platform.OS === "ios" ? insets.bottom : 0)
          }
        />
      ) : views.isPending ? null : (
        <EmptyState
          title={t("library.no_libraries_found")}
          action={{
            label: t("home.retry"),
            onPress: () => void views.refetch(),
          }}
        />
      )}
    </View>
  );
}

export const watchLibraryHref = (libraryId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(libraries)/titles/[libraryId]",
    params: { libraryId },
  }) as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
});
