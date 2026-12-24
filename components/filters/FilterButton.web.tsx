import { skipToken, useQuery } from "@tanstack/react-query";
import isEqual from "lodash/isEqual";
import type { FilterButtonProps, FilterSource } from "./FilterButton";
import { Pick } from "./web/Pick";
import { pickedLabel } from "./web/pickedLabel";

/** A library's filter in a browser: a button with its choices in a menu. */
export function FilterButton<T>({
  id,
  queryFn,
  options,
  queryKey,
  set,
  values,
  title,
  renderItemLabel,
  multiple = false,
}: FilterButtonProps<T> & FilterSource<T>) {
  const { data } = useQuery<T[]>({
    queryKey: ["filters", title, queryKey, id],
    queryFn: queryFn ?? skipToken,
    staleTime: 0,
    enabled: !!id && !!queryFn && !!queryKey,
  });
  const choices = options ?? data;
  if (!choices?.length) return null;
  const without = (item: T) => values.filter((value) => !isEqual(value, item));
  return (
    <Pick
      name={title}
      value={pickedLabel(title, values.map(renderItemLabel))}
      chosen={values.length > 0}
      groups={[
        choices.map((item) => {
          const checked = values.some((value) => isEqual(value, item));
          const label = renderItemLabel(item);
          return {
            key: label,
            label,
            checked,
            keepOpen: multiple,
            // The one in use, picked again, is taken off.
            onSelect: () =>
              set(
                checked ? without(item) : multiple ? [...values, item] : [item],
              ),
          };
        }),
      ]}
    />
  );
}
