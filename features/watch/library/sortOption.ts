import { SortByOption, type SortOption } from "@/utils/atoms/filters";

// The sort atoms are shared, so a key picked in another library can reach a list that lacks it.
export const resolveSortKey = (
  selected: SortByOption | undefined,
  options: readonly SortOption[],
): SortByOption =>
  selected && options.some((option) => option.key === selected)
    ? selected
    : SortByOption.SortName;
