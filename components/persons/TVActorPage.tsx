import type { Api } from "@jellyfin/sdk";
import type {
  BaseItemDto,
  BaseItemKind,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getLibraryApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useSegments } from "expo-router";
import { useAtomValue } from "jotai";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVHorizontalList } from "@/components/tv/TVHorizontalList";
import { TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TV_PERSON_PHOTO } from "@/components/tv/TVPersonCard";
import { TVPersonHead } from "@/components/tv/TVPersonHead";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TV_SNAP_ROW, TV_SNAP_TOP } from "@/constants/TVScroll";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { getUserItemData } from "@/utils/jellyfin/user-library/getUserItemData";

const ROW_LIMIT = 50;

/** The person's films or series, newest first. */
const fetchFilmography = async (
  api: Api,
  userId: string,
  personId: string,
  type: BaseItemKind,
) => {
  const response = await getLibraryApi(api).getItems({
    userId,
    personIds: [personId],
    startIndex: 0,
    limit: ROW_LIMIT,
    sortOrder: ["Descending", "Descending", "Ascending"],
    includeItemTypes: [type],
    recursive: true,
    fields: ["ParentId", "PrimaryImageAspectRatio"],
    sortBy: ["PremiereDate", "ProductionYear", "SortName"],
    collapseBoxSetItems: false,
  });
  return response.data.Items ?? [];
};

export const TVActorPage: React.FC<{ personId: string }> = ({ personId }) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const from = (useSegments() as string[])[2] || "(home)";
  const { padding } = useScaledTVSizes();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const enabled = !!personId && !!api && !!userId;

  const { data: person } = useQuery({
    queryKey: ["item", personId],
    queryFn: () => getUserItemData({ api, userId, itemId: personId }),
    enabled,
    staleTime: 60,
  });
  const { data: movies, isLoading: isLoadingMovies } = useQuery({
    queryKey: ["actor", "movies", personId],
    queryFn: () => fetchFilmography(api!, userId!, personId, "Movie"),
    enabled,
    staleTime: 60,
  });
  const { data: series, isLoading: isLoadingSeries } = useQuery({
    queryKey: ["actor", "series", personId],
    queryFn: () => fetchFilmography(api!, userId!, personId, "Series"),
    enabled,
    staleTime: 60,
  });

  // Once: a first card scrolled away and back would pull the focus to itself.
  const [focusGiven, setFocusGiven] = useState(false);
  const giveFocus = useCallback(() => setFocusGiven(true), []);

  const open = useCallback(
    (item: BaseItemDto) => router.push(getItemNavigation(item, from) as any),
    [router, from],
  );

  // Both at once: a row arriving above the other would move what the remote is on.
  const isLoading = isLoadingMovies || isLoadingSeries;
  const rows = [
    { title: t("item_card.movies"), items: movies ?? [] },
    { title: t("item_card.shows"), items: series ?? [] },
  ].filter(({ items }) => items.length > 0);

  return (
    <TVPage>
      <TVPersonHead
        name={person?.Name}
        photo={getItemImageUrl(api, person, "primary", {
          width: TV_PERSON_PHOTO,
          height: TV_PERSON_PHOTO,
        })}
        born={person?.ProductionLocations?.[0]}
        biography={person?.Overview}
      />
      {isLoading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : rows.length === 0 ? (
        <TVPageNote title={t("common.no_results")} />
      ) : (
        rows.map(({ title, items }, row) => (
          // The first row shares the screen with whose page it is.
          <View key={title} {...(row === 0 ? TV_SNAP_TOP : TV_SNAP_ROW)}>
            <TVSectionTitle>{title}</TVSectionTitle>
            <TVHorizontalList
              data={items}
              horizontalPadding={padding.horizontal}
              keyExtractor={(item) => item.Id!}
              renderItem={({ item, index }) => (
                <TVPosterCard
                  item={item}
                  onPress={open}
                  onLongPress={showItemActions}
                  onFocus={giveFocus}
                  hasTVPreferredFocus={!focusGiven && row === 0 && index === 0}
                />
              )}
            />
          </View>
        ))
      )}
    </TVPage>
  );
};
