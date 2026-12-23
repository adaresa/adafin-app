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
import { useAtom } from "jotai";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { TVBelowTabBar } from "@/components/tv/TVBelowTabBar";
import {
  TV_NAMED_CARD_COLUMNS,
  TVNamedCard,
  useTVNamedCardWidth,
} from "@/components/tv/TVNamedCard";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { tide } from "@/design/colors";
import { aspect } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { writeErrorLog } from "@/utils/log";

const COUNT_LABEL_KEYS: Partial<Record<CollectionType, string>> = {
  movies: "library.holds.movies",
  tvshows: "library.holds.series",
  boxsets: "library.holds.boxsets",
  playlists: "library.holds.playlists",
  livetv: "library.holds.channels",
};

/** What was made to be watched comes first; the server sorts by name. */
const LAST: (CollectionType | undefined)[] = ["boxsets", "playlists"];
const placeOf = ({ CollectionType }: BaseItemDto) =>
  LAST.indexOf(CollectionType ?? undefined);

interface LibraryWithPreview extends BaseItemDto {
  previewItems?: BaseItemDto[];
  itemCount?: number;
}

export const TVLibraries: React.FC = () => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const { settings } = useSettings();
  const router = useRouter();
  const { t } = useTranslation();
  const width = useTVNamedCardWidth();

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

  const countOf = ({ itemCount, CollectionType }: LibraryWithPreview) =>
    itemCount === undefined
      ? undefined
      : t(
          COUNT_LABEL_KEYS[CollectionType ?? "unknown"] ??
            "library.holds.items",
          {
            count: itemCount,
          },
        );

  // The server lists its playlists even when there are none.
  const shown = (librariesWithData ?? (libraries as LibraryWithPreview[]))
    .filter(
      ({ CollectionType, itemCount }) =>
        CollectionType !== "playlists" || itemCount,
    )
    .sort((a, b) => placeOf(a) - placeOf(b));
  const isLoading = viewsLoading || (dataLoading && libraries.length === 0);

  return (
    <TVBelowTabBar>
      <TVPage underTabBar>
        {isLoading ? (
          <ActivityIndicator size='large' color={tide.text2} />
        ) : shown.length === 0 ? (
          <TVPageNote title={t("library.no_libraries_found")} />
        ) : (
          <TVGrid columns={TV_NAMED_CARD_COLUMNS}>
            {shown.map((library) => (
              <TVNamedCard
                key={library.Id}
                name={library.Name ?? ""}
                detail={countOf(library)}
                uri={getItemImageUrl(
                  api,
                  library.previewItems?.[0] ?? library,
                  "backdrop",
                  { width, height: Math.round(width / aspect.landscape) },
                )}
                width={width}
                onPress={() => handleLibraryPress(library)}
              />
            ))}
          </TVGrid>
        )}
      </TVPage>
    </TVBelowTabBar>
  );
};
