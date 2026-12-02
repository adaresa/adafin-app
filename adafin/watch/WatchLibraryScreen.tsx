import { useQuery } from "@tanstack/react-query";
import { Stack, useLocalSearchParams } from "expo-router";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { EmptyState } from "@/adafin/design/components/EmptyState";
import { userViewsQuery } from "@/adafin/home/useHomeFeed";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { isShelfLibrary } from "./useWatchData";
import { WatchGrid } from "./WatchGrid";

/** iOS's floating tab bar draws over the page; Android's sits below it. */
const BOTTOM_CLEARANCE = Platform.OS === "ios" ? 96 : 24;

/**
 * Where a Movies or Shows shelf's arrow goes (M10): the whole library as a
 * grid, titled with the library's name, with a back button to Watch. The
 * library comes from the views Watch has just read (same query).
 */
export function WatchLibraryScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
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
          headerShown: true,
          headerTitle: library?.Name ?? "",
          headerBlurEffect: "none",
          headerTransparent: Platform.OS === "ios",
          headerShadowVisible: false,
        }}
      />
      {library && isShelfLibrary(library) ? (
        <WatchGrid
          library={library}
          bottomInset={insets.bottom + BOTTOM_CLEARANCE}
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

/** The page's link, for a shelf's arrow. */
export const watchLibraryHref = (libraryId: string) =>
  ({
    pathname: "/(auth)/(tabs)/(libraries)/titles/[libraryId]",
    params: { libraryId },
  }) as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
});
