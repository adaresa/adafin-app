import { FontAwesome } from "@expo/vector-icons";
import type { Api } from "@jellyfin/sdk";
import type { TFunction } from "i18next";
import type { ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, TouchableOpacity } from "react-native";
import { Text } from "@/components/common/Text";
import { FilterButton } from "@/components/filters/FilterButton";
import {
  SortSheetContent,
  type SortSheetContentProps,
} from "@/components/filters/SortSheetContent";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import type {
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
} from "@/utils/atoms/filters";
import { fetchFilterValues } from "./library/filterValues";

// The filter bar brings this gap as its own padding; a tab without one leaves it itself.
export const LIST_HEADER_GAP = 16;

export interface FilterChip {
  key: string;
  component: ReactElement;
}

export const FilterChipBar = ({
  items,
  extraData,
}: {
  items: FilterChip[];
  extraData?: unknown;
}) => (
  <FlatList
    horizontal
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={{
      display: "flex",
      paddingHorizontal: 15,
      paddingVertical: LIST_HEADER_GAP,
      flexDirection: "row",
    }}
    extraData={extraData}
    data={items}
    renderItem={({ item }) => item.component}
    keyExtractor={(item) => item.key}
  />
);

interface Picks {
  values: string[];
  set: (values: string[]) => void;
}

export const parentFilterChips = ({
  id,
  api,
  userId,
  t,
  genres,
  years,
  tags,
}: {
  id: string;
  api: Api | null;
  userId: string | undefined;
  t: TFunction;
  genres: Picks;
  years: Picks;
  tags: Picks;
}): FilterChip[] => [
  {
    key: "genre",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='genreFilter'
        queryFn={async () => {
          if (!api) return null;
          return fetchFilterValues(api, userId, id, "Genres");
        }}
        set={genres.set}
        values={genres.values}
        title={t("library.filters.genres")}
        renderItemLabel={(item) => item.toString()}
      />
    ),
  },
  {
    key: "year",
    component: (
      <FilterButton
        className='mr-1'
        id={id}
        queryKey='yearFilter'
        queryFn={async () => {
          if (!api) return null;
          return fetchFilterValues(api, userId, id, "Years");
        }}
        set={years.set}
        values={years.values}
        title={t("library.filters.years")}
        renderItemLabel={(item) => item.toString()}
      />
    ),
  },
  // Only to clear one that an older version saved with the library.
  ...(tags.values.length > 0
    ? [
        {
          key: "tags",
          component: (
            <FilterButton
              className='mr-1'
              id={id}
              queryKey='tagsFilter'
              queryFn={async () => {
                if (!api) return null;
                return fetchFilterValues(api, userId, id, "Tags");
              }}
              set={tags.set}
              values={tags.values}
              title={t("library.filters.tags")}
              renderItemLabel={(item) => item.toString()}
            />
          ),
        },
      ]
    : []),
];

const SortButton = ({
  options,
  sortBy,
  sortOrder,
  onChange,
}: Omit<SortSheetContentProps, "onClose">) => {
  const { t } = useTranslation();
  const { showModal, hideModal } = useGlobalModal();
  return (
    <TouchableOpacity
      onPress={() =>
        showModal(
          <SortSheetContent
            options={options}
            sortBy={sortBy}
            sortOrder={sortOrder}
            onChange={onChange}
            onClose={hideModal}
          />,
        )
      }
      accessibilityRole='button'
      accessibilityHint={t("library.filters.sort_by")}
      className='mr-1 px-3 py-1.5 rounded-full flex flex-row items-center space-x-1 bg-neutral-900 border border-neutral-900'
    >
      <Text className='text-neutral-100 text-xs font-semibold'>
        {options.find((option) => option.key === sortBy)?.value ??
          t("library.filters.sort_by")}
      </Text>
      <FontAwesome
        name='sort'
        size={14}
        color='white'
        style={{ opacity: 0.5 }}
      />
    </TouchableOpacity>
  );
};

export const sortChip = ({
  sortOptions,
  sortBy,
  setSortBy,
  sortOrder,
  setSortOrder,
}: {
  sortOptions: ReturnType<typeof sortOptionsFor>;
  sortBy: SortByOption[];
  setSortBy: (sortBy: SortByOption[]) => void;
  sortOrder: SortOrderOption[];
  setSortOrder: (sortOrder: SortOrderOption[]) => void;
}): FilterChip => ({
  key: "sort",
  component: (
    <SortButton
      options={sortOptions}
      sortBy={sortBy[0]}
      sortOrder={sortOrder[0]}
      onChange={(by, order) => {
        setSortBy([by]);
        setSortOrder([order]);
      }}
    />
  ),
});
