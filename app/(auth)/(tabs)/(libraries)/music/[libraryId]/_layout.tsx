import { Stack, useLocalSearchParams } from "expo-router";
import TopTabs from "expo-router/js-top-tabs";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { MusicLibraryIdContext } from "@/features/music/MusicLibraryContext";
import { MusicTabBar } from "@/features/music/MusicTabBar";
import { tabRootHeaderOptions } from "@/features/shell/TabRootHeader";

// Opens on For you; without an anchor the tabs open on the first by name, Albums.
export const unstable_settings = { anchor: "suggestions" };

const Layout = () => {
  const { libraryId } = useLocalSearchParams<{ libraryId: string }>();
  const { t } = useTranslation();

  return (
    <>
      <Stack.Screen
        options={{
          title: t("music.title"),
          headerStyle: { backgroundColor: tide.bg },
          headerTitleStyle: tabRootHeaderOptions.headerTitleStyle,
          headerShadowVisible: false,
        }}
      />
      <MusicLibraryIdContext value={libraryId}>
        <TopTabs
          keyboardDismissMode='none'
          tabBar={(props) => <MusicTabBar {...props} />}
          screenOptions={{
            animationEnabled: true,
            lazy: true,
            swipeEnabled: true,
            sceneStyle: { backgroundColor: tide.bg },
          }}
        >
          <TopTabs.Screen
            name='suggestions'
            options={{ title: t("music.tabs.suggestions") }}
          />
          <TopTabs.Screen
            name='albums'
            options={{ title: t("music.tabs.albums") }}
          />
          <TopTabs.Screen
            name='artists'
            options={{ title: t("music.tabs.artists") }}
          />
          <TopTabs.Screen
            name='playlists'
            options={{ title: t("music.tabs.playlists") }}
          />
        </TopTabs>
      </MusicLibraryIdContext>
    </>
  );
};

export default Layout;
