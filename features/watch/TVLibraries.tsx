import type {
  BaseItemDto,
  CollectionType,
} from "@jellyfin/sdk/lib/generated-client/models";
import {
  getLibraryApi,
  getLiveTvApi,
  getUserViewApi,
} from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { useAtom, useAtomValue } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVBelowTabBar } from "@/components/tv/TVBelowTabBar";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide, withAlpha } from "@/design/colors";
import { aspect } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { writeErrorLog } from "@/utils/log";
import { scaleSize } from "@/utils/scaleSize";

const COLUMNS = 3;

const COUNT_LABEL_KEYS: Partial<Record<CollectionType, string>> = {
  movies: "library.item_types.movies",
  tvshows: "library.item_types.series",
  boxsets: "library.item_types.boxsets",
  playlists: "library.item_types.playlists",
  livetv: "live_tv.tabs.channels",
};

interface LibraryWithPreview extends BaseItemDto {
  previewItems?: BaseItemDto[];
  itemCount?: number;
}

/** One library: something out of it, with its name on it. */
const TVLibraryCard: React.FC<{
  library: LibraryWithPreview;
  width: number;
  onPress: (library: BaseItemDto) => void;
}> = ({ library, width, onPress }) => {
  const api = useAtomValue(apiAtom);
  const { t } = useTranslation();
  const uri = getItemImageUrl(
    api,
    library.previewItems?.[0] ?? library,
    "backdrop",
    { width, height: Math.round(width / aspect.landscape) },
  );
  const count =
    library.itemCount === undefined
      ? undefined
      : `${library.itemCount} ${t(
          COUNT_LABEL_KEYS[library.CollectionType ?? "unknown"] ??
            "library.item_types.items",
        )}`;

  return (
    <TVArtworkButton
      width={width}
      aspectRatio={aspect.landscape}
      onPress={() => onPress(library)}
      accessibilityLabel={[library.Name, count].filter(Boolean).join(", ")}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          cachePolicy='memory-disk'
        />
      ) : null}
      <LinearGradient
        colors={[withAlpha(tide.bg, 0), withAlpha(tide.bg, 0.9)]}
        locations={[0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.words}>
        <TVText variant='heading' numberOfLines={1}>
          {library.Name}
        </TVText>
        {count ? (
          <TVText variant='caption' color='textBody' numberOfLines={1}>
            {count}
          </TVText>
        ) : null}
      </View>
    </TVArtworkButton>
  );
};

export const TVLibraries: React.FC = () => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const { settings } = useSettings();
  const router = useRouter();
  const { t } = useTranslation();
  const { padding, gaps } = useScaledTVSizes();
  const { width: windowWidth } = useWindowDimensions();
  const width = Math.floor(
    (windowWidth - 2 * padding.horizontal - (COLUMNS - 1) * gaps.item) /
      COLUMNS,
  );

  const { data: userViews, isLoading: viewsLoading } = useQuery({
    queryKey: ["user-views", user?.Id],
    queryFn: async () => {
      const response = await getUserViewApi(api!).getUserViews({
        userId: user?.Id,
      });
      return response.data.Items || [];
    },
    staleTime: 60 * 1000,
    enabled: !!api && !!user?.Id,
  });

  const libraries = useMemo(
    () =>
      userViews
        ?.filter((l) => !settings?.hiddenLibraries?.includes(l.Id!))
        .filter((l) => l.CollectionType !== "books")
        .filter((l) => l.CollectionType !== "music") || [],
    [userViews, settings?.hiddenLibraries],
  );

  const { data: librariesWithData, isLoading: dataLoading } = useQuery({
    queryKey: ["library-data", libraries.map((l) => l.Id).join(",")],
    queryFn: async () => {
      const results: LibraryWithPreview[] = await Promise.all(
        libraries.map(async (library) => {
          // Channels aren't children of the Live TV view, so getItems counts 0. A failed
          // count leaves only this row without one.
          if (library.CollectionType === "livetv") {
            try {
              const channels = await getLiveTvApi(api!).getLiveTvChannels({
                userId: user?.Id,
                limit: 1,
                addCurrentProgram: false,
              });
              return {
                ...library,
                itemCount: channels.data.TotalRecordCount,
                previewItems: [],
              };
            } catch (error) {
              writeErrorLog("Failed to count the Live TV channels", error);
              return { ...library, previewItems: [] };
            }
          }

          let itemType: string | undefined;
          if (library.CollectionType === "movies") itemType = "Movie";
          else if (library.CollectionType === "tvshows") itemType = "Series";
          else if (library.CollectionType === "boxsets") itemType = "BoxSet";
          else if (library.CollectionType === "playlists")
            itemType = "Playlist";

          const isPlaylistsLib = library.CollectionType === "playlists";

          const countResponse = await getLibraryApi(api!).getItems({
            userId: user?.Id,
            parentId: library.Id,
            recursive: true,
            limit: 0,
            includeItemTypes: itemType ? [itemType as any] : undefined,
            ...(isPlaylistsLib ? { mediaTypes: ["Video"] } : {}),
          });

          const previewResponse = await getLibraryApi(api!).getItems({
            userId: user?.Id,
            parentId: library.Id,
            recursive: true,
            limit: 1,
            sortBy: ["Random"],
            includeItemTypes: itemType ? [itemType as any] : undefined,
            imageTypes: ["Backdrop"],
            ...(isPlaylistsLib ? { mediaTypes: ["Video"] } : {}),
          });

          return {
            ...library,
            itemCount: countResponse.data.TotalRecordCount,
            previewItems: previewResponse.data.Items || [],
          };
        }),
      );
      return results;
    },
    enabled: !!api && !!user?.Id && libraries.length > 0,
    staleTime: 60 * 1000,
  });

  const handleLibraryPress = useCallback(
    (library: BaseItemDto) => {
      if (library.CollectionType === "livetv") {
        router.push("/(auth)/(tabs)/(libraries)/livetv/programs");
        return;
      }
      if (library.CollectionType === "music") {
        router.push({
          pathname: `/(auth)/(tabs)/(libraries)/music/[libraryId]/suggestions`,
          params: { libraryId: library.Id! },
        });
      } else {
        router.push({
          pathname: "/(auth)/(tabs)/(libraries)/[libraryId]",
          params: { libraryId: library.Id! },
        });
      }
    },
    [router],
  );

  const shown = librariesWithData ?? libraries;
  const isLoading = viewsLoading || (dataLoading && libraries.length === 0);

  return (
    <TVBelowTabBar>
      <TVPage underTabBar>
        {isLoading ? (
          <ActivityIndicator size='large' color={tide.text2} />
        ) : shown.length === 0 ? (
          <TVPageNote title={t("library.no_libraries_found")} />
        ) : (
          <TVGrid>
            {shown.map((library) => (
              <TVLibraryCard
                key={library.Id}
                library={library}
                width={width}
                onPress={handleLibraryPress}
              />
            ))}
          </TVGrid>
        )}
      </TVPage>
    </TVBelowTabBar>
  );
};

const styles = StyleSheet.create({
  words: {
    position: "absolute",
    left: scaleSize(28),
    right: scaleSize(28),
    bottom: scaleSize(22),
  },
});
