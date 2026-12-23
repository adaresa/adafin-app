import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { useTVFirstCard } from "@/components/tv/hooks/useTVFirstCard";
import { TVGrid, TVPage, useTVGridCards } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import {
  type SortByOption,
  type SortOrderOption,
  type sortOptionsFor,
  sortOrderOptions,
} from "@/utils/atoms/filters";
import type { TVLibrarySheetState } from "@/utils/atoms/tvLibrarySheet";
import { useTVFilterValues } from "./library/filterValues";
import { filterSummary, optionsWithAll, toggled } from "./library/librarySheet";
import { useLiveTVSheet } from "./library/useLiveTVSheet";
import {
  TVLibraryToolbar,
  type TVLibraryToolbarAction,
} from "./TVLibraryToolbar";

/** Up to here a collection is seen at a glance: sorting and filtering it is only in the way. */
const AT_A_GLANCE = 18;

interface Filter {
  picked: string[];
  set: (values: string[]) => void;
}

interface Props {
  collectionId: string;
  title: string;
  items: BaseItemDto[];
  total: number;
  isLoading: boolean;
  isFetching: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => unknown;
  genres: Filter;
  years: Filter;
  tags: Filter;
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption;
  setSortBy: (sortBy: SortByOption[]) => void;
  sortOrder: SortOrderOption;
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
}

export const TVCollectionView: React.FC<Props> = ({
  collectionId,
  title,
  items,
  total,
  isLoading,
  isFetching,
  hasNextPage,
  fetchNextPage,
  genres,
  years,
  tags,
  sortOptions,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { columns, width } = useTVGridCards();
  const { showItemActions } = useTVItemActionModal();
  const values = useTVFilterValues(
    useAtomValue(apiAtom),
    useAtomValue(userAtom)?.Id,
    collectionId,
  );

  const open = useCallback(
    (item: BaseItemDto) =>
      router.push(getItemNavigation(item, "(home)") as any),
    [router],
  );
  const loadMore = useCallback(() => {
    if (hasNextPage && !isFetching) fetchNextPage();
  }, [hasNextPage, isFetching, fetchNextPage]);

  const setFirstCard = useTVFirstCard(items.length > 0);
  const filters = [genres, years, tags];
  const activeCount = filters.filter(({ picked }) => picked.length > 0).length;

  const buildSheet = useMemo(() => {
    const all = t("library.filters.all");
    const count = (count: number) =>
      t("library.filters.selected_count", { count });
    const filterGroup = (
      key: string,
      label: string,
      offered: (string | number)[] | undefined,
      { picked, set }: Filter,
    ) => {
      const options = optionsWithAll(all, offered, picked);
      return {
        key,
        label,
        options,
        multi: true,
        summary: filterSummary(options, { all, count }),
        onSelect: (value: string) => set(toggled(picked, value)),
      };
    };
    const sortGroup = <Value extends string>(
      key: string,
      label: string,
      offered: { key: Value; value: string }[],
      picked: Value,
      set: (values: Value[]) => void,
    ) => ({
      key,
      label,
      options: offered.map((option) => ({
        label: option.value,
        value: option.key,
        selected: option.key === picked,
      })),
      summary: offered.find((option) => option.key === picked)?.value ?? "",
      onSelect: (value: string) => set([value as Value]),
    });
    return (kind: "sort" | "filters"): NonNullable<TVLibrarySheetState> =>
      kind === "sort"
        ? {
            title: t("library.sort"),
            groups: [
              sortGroup(
                "sortBy",
                t("library.filters.sort_by"),
                sortOptions,
                sortBy,
                setSortBy,
              ),
              sortGroup(
                "sortOrder",
                t("library.filters.sort_order"),
                sortOrderOptions,
                sortOrder,
                setSortOrder,
              ),
            ],
          }
        : {
            title: t("library.filters.title"),
            groups: [
              filterGroup(
                "genres",
                t("library.filters.genres"),
                values.genres,
                genres,
              ),
              filterGroup(
                "years",
                t("library.filters.years"),
                values.years,
                years,
              ),
              filterGroup("tags", t("library.filters.tags"), values.tags, tags),
            ],
            onReset:
              activeCount > 0
                ? () => {
                    for (const { set } of [genres, years, tags]) set([]);
                  }
                : undefined,
          };
  }, [
    t,
    values.genres,
    values.years,
    values.tags,
    genres.picked,
    years.picked,
    tags.picked,
    activeCount,
    sortOptions,
    sortBy,
    setSortBy,
    sortOrder,
    setSortOrder,
  ]);
  const showSheet = useLiveTVSheet(buildSheet);

  // It stays large: the total is unknown while a new order loads, and the button
  // just used would go away with the focus on it.
  const [large, setLarge] = useState(false);
  if (!large && (total > AT_A_GLANCE || activeCount > 0)) setLarge(true);
  const actions: TVLibraryToolbarAction[] = [
    {
      key: "sort",
      icon: "sort",
      label: t("library.sort"),
      onPress: () => showSheet("sort"),
    },
    {
      key: "filters",
      icon: "filters",
      label:
        activeCount > 0
          ? t("library.filters.title_count", { count: activeCount })
          : t("library.filters.title"),
      onPress: () => showSheet("filters"),
    },
  ];

  return (
    <TVPage onEndReached={loadMore}>
      {large ? (
        <TVLibraryToolbar title={title} actions={actions} />
      ) : (
        <TVText variant='title' numberOfLines={1}>
          {title}
        </TVText>
      )}
      {isLoading ? null : items.length === 0 ? (
        <TVPageNote title={t("search.no_results")} />
      ) : (
        <TVGrid columns={columns}>
          {items.map((item, index) => (
            <TVPosterCard
              key={item.Id}
              item={item}
              width={width}
              onPress={open}
              onLongPress={showItemActions}
              refSetter={index === 0 ? setFirstCard : undefined}
            />
          ))}
        </TVGrid>
      )}
      {isFetching ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : null}
    </TVPage>
  );
};
