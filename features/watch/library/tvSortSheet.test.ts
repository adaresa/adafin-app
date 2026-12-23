import type { TFunction } from "i18next";
import {
  SortByOption,
  SortOrderOption,
  sortOptionsFor,
} from "@/utils/atoms/filters";
import { tvSortSheet } from "./tvSortSheet";

const t = ((key: string) => key) as unknown as TFunction;

const open = (sortBy: SortByOption, sortOrder = SortOrderOption.Ascending) => {
  const onChange = jest.fn();
  const group = tvSortSheet({
    t,
    options: sortOptionsFor("movies"),
    sortBy,
    sortOrder,
    onChange,
  }).groups[0];
  return { group, onChange };
};

describe("tvSortSheet", () => {
  test("a pick starts in its natural order", () => {
    const { group, onChange } = open(SortByOption.SortName);

    group.onSelect(SortByOption.DateCreated);

    expect(onChange).toHaveBeenCalledWith(
      SortByOption.DateCreated,
      SortOrderOption.Descending,
    );
  });

  test("the other order keeps the sort", () => {
    const { group, onChange } = open(
      SortByOption.DateCreated,
      SortOrderOption.Descending,
    );
    const oldest = group.options.find(
      ({ label }) => label === "library.filters.order_oldest",
    );

    group.onSelect(oldest?.value ?? "");

    expect(onChange).toHaveBeenCalledWith(
      SortByOption.DateCreated,
      SortOrderOption.Ascending,
    );
  });

  test("choosing the sort in use again leaves its order alone", () => {
    const { group, onChange } = open(
      SortByOption.DateCreated,
      SortOrderOption.Ascending,
    );

    group.onSelect(SortByOption.DateCreated);

    expect(onChange).not.toHaveBeenCalled();
  });

  test("offers every sort once, and starts on the one in use", () => {
    const { group } = open(SortByOption.IndexNumber);
    const sorts = group.options.filter(
      ({ value }) => !value.startsWith("order:"),
    );

    expect(sorts.map(({ value }) => value).sort()).toEqual(
      sortOptionsFor("movies")
        .map(({ key }) => key as string)
        .sort(),
    );
    expect(group.options[group.startAt ?? -1].value).toBe(
      SortByOption.IndexNumber,
    );
  });

  test("a shuffle has no order", () => {
    const { group } = open(SortByOption.Random);

    expect(group.options.some(({ value }) => value.startsWith("order:"))).toBe(
      false,
    );
  });
});
