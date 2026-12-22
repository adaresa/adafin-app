import {
  SortByOption,
  type SortOption,
  SortOrderOption,
} from "@/utils/atoms/filters";

// The sort atoms are shared, so a key picked in another library can reach a list that lacks it.
export const resolveSortKey = (
  selected: SortByOption | undefined,
  options: readonly SortOption[],
): SortByOption =>
  selected && options.some((option) => option.key === selected)
    ? selected
    : SortByOption.SortName;

/** What most people sort by; the sheet keeps the rest one tap further in. */
const EVERYDAY_SORTS = new Set<SortByOption>([
  SortByOption.SortName,
  SortByOption.DateCreated,
  SortByOption.DateLastContentAdded,
  SortByOption.PremiereDate,
  SortByOption.CommunityRating,
  SortByOption.DatePlayed,
  SortByOption.Runtime,
  SortByOption.Random,
]);

/** The list in two, in its own order. The sort in use is always in sight. */
export const splitSortOptions = (
  options: readonly SortOption[],
  selected: SortByOption | undefined,
): { everyday: SortOption[]; more: SortOption[] } => {
  const inSight = ({ key }: SortOption) =>
    EVERYDAY_SORTS.has(key) || key === selected;
  return {
    everyday: options.filter(inSight),
    more: options.filter((option) => !inSight(option)),
  };
};

type OrderWords = "name" | "date" | "amount" | "length" | "plain";

const ORDER_WORDS: Partial<Record<SortByOption, OrderWords>> = {
  [SortByOption.SortName]: "name",
  [SortByOption.Studio]: "name",
  [SortByOption.DateCreated]: "date",
  [SortByOption.DateLastContentAdded]: "date",
  [SortByOption.DatePlayed]: "date",
  [SortByOption.PremiereDate]: "date",
  [SortByOption.StartDate]: "date",
  [SortByOption.ProductionYear]: "date",
  [SortByOption.CommunityRating]: "amount",
  [SortByOption.CriticRating]: "amount",
  [SortByOption.PlayCount]: "amount",
  [SortByOption.Runtime]: "length",
};

const orderWords = (key: SortByOption): OrderWords =>
  ORDER_WORDS[key] ?? "plain";

/** The order a sort starts in: the newest and the best rated come first. */
export const naturalSortOrder = (key: SortByOption): SortOrderOption =>
  ["date", "amount"].includes(orderWords(key))
    ? SortOrderOption.Descending
    : SortOrderOption.Ascending;

/** The two orders in the sort's own words, its natural one first. */
export const sortOrdersFor = (
  key: SortByOption,
): { order: SortOrderOption; labelKey: string }[] => {
  // A shuffle has no order.
  if (key === SortByOption.Random) return [];
  const natural = naturalSortOrder(key);
  const other =
    natural === SortOrderOption.Ascending
      ? SortOrderOption.Descending
      : SortOrderOption.Ascending;
  return [natural, other].map((order) => ({
    order,
    labelKey: LABEL_KEYS[orderWords(key)][order],
  }));
};

const LABEL_KEYS: Record<OrderWords, Record<SortOrderOption, string>> = {
  name: {
    Ascending: "library.filters.order_a_to_z",
    Descending: "library.filters.order_z_to_a",
  },
  date: {
    Ascending: "library.filters.order_oldest",
    Descending: "library.filters.order_newest",
  },
  amount: {
    Ascending: "library.filters.order_lowest",
    Descending: "library.filters.order_highest",
  },
  length: {
    Ascending: "library.filters.order_shortest",
    Descending: "library.filters.order_longest",
  },
  plain: {
    Ascending: "library.filters.asc",
    Descending: "library.filters.desc",
  },
};
