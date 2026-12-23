import {
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
} from "@/utils/atoms/filters";
import {
  naturalSortOrder,
  resolveSortKey,
  sortOrdersFor,
  splitSortOptions,
} from "./sortOption";

// settings.ts drags in the provider stack; only the sort constants are used.

describe("resolveSortKey", () => {
  test("keeps a key the shown list offers", () => {
    expect(
      resolveSortKey(SortByOption.PremiereDate, sortOptionsFor(undefined)),
    ).toBe(SortByOption.PremiereDate);
  });

  // The shared sort atom can hold the Shows-only key when a collection opens,
  // and the shared list has no label for it (an empty chip on TV).
  test("falls back to Name for a key carried over from a Shows library", () => {
    expect(
      resolveSortKey(
        SortByOption.DateLastContentAdded,
        sortOptionsFor(undefined),
      ),
    ).toBe(SortByOption.SortName);
  });

  test("keeps that key when the collection is itself a Shows view", () => {
    expect(
      resolveSortKey(
        SortByOption.DateLastContentAdded,
        sortOptionsFor("tvshows"),
      ),
    ).toBe(SortByOption.DateLastContentAdded);
  });

  test("falls back to Name when nothing is selected", () => {
    expect(resolveSortKey(undefined, sortOptionsFor("movies"))).toBe(
      SortByOption.SortName,
    );
  });
});

describe("splitSortOptions", () => {
  const options = sortOptionsFor("movies");
  const keys = (list: { key: SortByOption }[]) => list.map(({ key }) => key);

  test("drops nothing: what is not everyday is under more", () => {
    const { everyday, more } = splitSortOptions(options, SortByOption.SortName);

    expect(keys(everyday)).toEqual([
      SortByOption.SortName,
      SortByOption.CommunityRating,
      SortByOption.DateCreated,
      SortByOption.PremiereDate,
    ]);
    expect([...keys(everyday), ...keys(more)].sort()).toEqual(
      keys(options).sort(),
    );
  });

  test("keeps a rare sort in sight while it is in use", () => {
    const { everyday, more } = splitSortOptions(options, SortByOption.Studio);

    expect(keys(everyday)).toContain(SortByOption.Studio);
    expect(keys(more)).not.toContain(SortByOption.Studio);
  });
});

describe("the order of a sort", () => {
  test("starts with the newest, the best rated and A", () => {
    expect(naturalSortOrder(SortByOption.DateCreated)).toBe(
      SortOrderOption.Descending,
    );
    expect(naturalSortOrder(SortByOption.CommunityRating)).toBe(
      SortOrderOption.Descending,
    );
    expect(naturalSortOrder(SortByOption.SortName)).toBe(
      SortOrderOption.Ascending,
    );
  });

  test("is named in the sort's own words, natural one first", () => {
    expect(sortOrdersFor(SortByOption.DateCreated)).toEqual([
      { order: "Descending", labelKey: "library.filters.order_newest" },
      { order: "Ascending", labelKey: "library.filters.order_oldest" },
    ]);
  });

  test("is not offered for a shuffle", () => {
    expect(sortOrdersFor(SortByOption.Random)).toEqual([]);
  });
});
