import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { tide } from "@/design/colors";
import { Chip } from "@/design/components/Chip";
import { layout } from "@/design/space";
import { CreatePlaylistModal } from "@/features/music/CreatePlaylistModal";
import { useMusicLibraryId } from "@/features/music/MusicLibraryContext";
import { MusicPagedList } from "@/features/music/MusicPagedList";
import { MusicPlaylistCard } from "@/features/music/MusicPlaylistCard";
import {
  MusicLoadFailed,
  MusicMessage,
  MusicRowsSkeleton,
  musicLibraryGate,
} from "@/features/music/MusicStates";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

const ITEMS_PER_PAGE = 40;

const SORTS = [
  { key: "name", by: "SortName", order: "Ascending" },
  { key: "name_reversed", by: "SortName", order: "Descending" },
  { key: "newest", by: "DateCreated", order: "Descending" },
  { key: "oldest", by: "DateCreated", order: "Ascending" },
] as const;

export default function PlaylistsScreen() {
  const libraryId = useMusicLibraryId();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { t } = useTranslation();

  const [createOpen, setCreateOpen] = useState(false);
  const [sort, setSort] = useState<(typeof SORTS)[number]>(SORTS[0]);

  const isReady = Boolean(api && user?.Id && libraryId);

  const {
    data,
    isError,
    isPending,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["music-playlists", libraryId, user?.Id, sort.by, sort.order],
    queryFn: async ({ pageParam = 0 }) => {
      const response = await getLibraryApi(api!).getItems({
        userId: user?.Id,
        includeItemTypes: ["Playlist"],
        sortBy: [sort.by],
        sortOrder: [sort.order],
        limit: ITEMS_PER_PAGE,
        startIndex: pageParam,
        recursive: true,
        mediaTypes: ["Audio"],
      });
      return {
        items: response.data.Items || [],
        totalCount: response.data.TotalRecordCount || 0,
        startIndex: pageParam,
      };
    },
    getNextPageParam: (lastPage) => {
      const nextStart = lastPage.startIndex + ITEMS_PER_PAGE;
      return nextStart < lastPage.totalCount ? nextStart : undefined;
    },
    initialPageParam: 0,
    enabled: isReady,
    // Sorted anew, the list stands until the new order is in.
    placeholderData: keepPreviousData,
  });

  const playlists = useMemo(() => {
    return data?.pages.flatMap((page) => page.items) || [];
  }, [data]);

  const sortGroups = useMemo(
    () => [
      {
        options: SORTS.map((option) => ({
          type: "radio" as const,
          label: t(`music.sort.${option.key}`),
          value: option.key,
          selected: option.key === sort.key,
          onPress: () => setSort(option),
        })),
      },
    ],
    [sort, t],
  );
  const sortTrigger = useMemo(
    () => <Chip icon='sort' label={t(`music.sort.${sort.key}`)} />,
    [sort, t],
  );

  const gate = musicLibraryGate(!!api && !!user?.Id, libraryId, t);
  if (gate) return gate;

  const create = (
    <CreatePlaylistModal open={createOpen} setOpen={setCreateOpen} />
  );

  if (playlists.length === 0) {
    // Saved playlists win over an error, so the list works offline.
    if (isError) return <MusicLoadFailed onRetry={() => void refetch()} />;
    if (isPending) {
      return (
        <View style={styles.page}>
          <MusicRowsSkeleton />
        </View>
      );
    }
    return (
      <>
        <MusicMessage
          title={t("music.no_playlists")}
          message={t("music.no_playlists_message")}
          action={{
            label: t("music.playlists.new_playlist"),
            onPress: () => setCreateOpen(true),
          }}
        />
        {create}
      </>
    );
  }

  return (
    <>
      <MusicPagedList
        items={playlists}
        refetch={refetch}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        fetchNextPage={fetchNextPage}
        header={
          <View style={styles.tools}>
            <PlatformDropdown
              title={t("music.sort.title")}
              trigger={sortTrigger}
              groups={sortGroups}
            />
            <Chip
              icon='add'
              label={t("music.playlists.new_playlist")}
              onPress={() => setCreateOpen(true)}
            />
          </View>
        }
        renderItem={(playlist) => <MusicPlaylistCard playlist={playlist} />}
      />
      {create}
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  tools: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: layout.chipGap,
    paddingHorizontal: layout.screenMargin,
    paddingBottom: 8,
  },
});
