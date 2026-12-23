import type { TFunction } from "i18next";
import type {
  SortByOption,
  SortOption,
  SortOrderOption,
} from "@/utils/atoms/filters";
import type {
  TVLibrarySheetGroup,
  TVLibrarySheetState,
} from "@/utils/atoms/tvLibrarySheet";
import {
  naturalSortOrder,
  resolveSortKey,
  sortOrdersFor,
  splitSortOptions,
} from "./sortOption";

const ORDER = "order:";

/**
 * The TV's sorts in one list, as on phones: a pick starts in its natural order, so one press is
 * enough for "newest first". Its other order comes next, and the rarer sorts last.
 */
export const tvSortSheet = ({
  t,
  options,
  sortBy,
  sortOrder,
  onChange,
}: {
  t: TFunction;
  options: readonly SortOption[];
  sortBy: SortByOption | undefined;
  sortOrder: SortOrderOption | undefined;
  onChange: (sortBy: SortByOption, sortOrder: SortOrderOption) => void;
}): NonNullable<TVLibrarySheetState> => {
  const chosen = resolveSortKey(sortBy, options);
  const { everyday, more } = splitSortOptions(options, chosen);
  const row = ({ key, value }: SortOption) => ({
    label: value,
    value: key as string,
    selected: key === chosen,
  });
  const section = (title: string, rows: TVLibrarySheetGroup["options"]) =>
    rows.map((option, index) =>
      index === 0 ? { ...option, section: title } : option,
    );

  return {
    title: t("library.sort"),
    groups: [
      {
        key: "sort",
        label: t("library.sort"),
        summary: "",
        options: [
          ...everyday.map(row),
          ...section(
            t("library.filters.sort_order"),
            sortOrdersFor(chosen).map(({ order, labelKey }) => ({
              label: t(labelKey),
              value: `${ORDER}${order}`,
              selected: order === sortOrder,
            })),
          ),
          ...section(t("library.filters.more_sorts"), more.map(row)),
        ],
        startAt: everyday.findIndex(({ key }) => key === chosen),
        onSelect: (value) => {
          if (value.startsWith(ORDER)) {
            onChange(chosen, value.slice(ORDER.length) as SortOrderOption);
          } else if (value !== chosen) {
            const key = value as SortByOption;
            onChange(key, naturalSortOrder(key));
          }
        },
      },
    ],
  };
};
