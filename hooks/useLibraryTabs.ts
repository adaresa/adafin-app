import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQueries } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { Platform } from "react-native";
import {
  getLibraryContainerTabs,
  getLibraryTabQuery,
  getVisibleLibraryTabs,
  LIBRARY_TAB_COUNT_KEY,
  type LibraryTab,
} from "@/features/watch/library/libraryTabs";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

const TAB_COUNT_STALE_TIME = 60 * 1000;

/** The Items / Collections / Playlists tabs allowed, non-empty and selected. */
export function useLibraryTabs(library: BaseItemDto | null | undefined) {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  // Per library: a screen handed another library opens on its items.
  const [selection, setSelection] = useState<{
    libraryId?: string;
    tab: LibraryTab;
  }>({ tab: "items" });
  const selectedTab =
    selection.libraryId === library?.Id ? selection.tab : "items";
  const setActiveTab = useCallback(
    (tab: LibraryTab) => setSelection({ libraryId: library?.Id, tab }),
    [library?.Id],
  );

  const serverVersion = useServerVersion();

  const containerTabs = useMemo(
    () => (library ? getLibraryContainerTabs(library, serverVersion) : []),
    [library, serverVersion],
  );

  const tabs = useQueries({
    queries: containerTabs.map((tab) => ({
      // Under "library-items" so LibraryChanged refreshes the counts too.
      queryKey: [
        "library-items",
        library?.Id,
        LIBRARY_TAB_COUNT_KEY,
        tab,
        user?.Id,
      ],
      queryFn: async (): Promise<number> => {
        if (!api || !library) return 0;
        const response = await getLibraryApi(api).getItems({
          userId: user?.Id,
          parentId: library.Id,
          recursive: true,
          limit: 1,
          enableTotalRecordCount: true,
          enableUserData: false,
          enableImages: false,
          ...getLibraryTabQuery(tab, library, Platform.isTV),
        });
        return (
          response.data.TotalRecordCount ?? response.data.Items?.length ?? 0
        );
      },
      enabled: !!api && !!user?.Id && !!library?.Id,
      staleTime: TAB_COUNT_STALE_TIME,
    })),
    combine: (counts) =>
      getVisibleLibraryTabs(
        containerTabs,
        Object.fromEntries(
          containerTabs.map((tab, index) => [tab, counts[index]?.data]),
        ),
      ),
  });

  return {
    tabs,
    // A tab can empty out while selected (its last collection deleted).
    activeTab: tabs.includes(selectedTab) ? selectedTab : "items",
    setActiveTab,
  };
}
