import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { MenuItem } from "@/components/menu/web/Menu";
import {
  naturalSortOrder,
  sortOrdersFor,
  splitSortOptions,
} from "@/features/watch/library/sortOption";
import type { SortOption } from "@/utils/atoms/filters";
import type { SortButtonProps } from "./SortButton";
import { Pick } from "./web/Pick";

/** What a grid is sorted by and which way, in one menu. */
export function SortButton({
  options,
  sortBy,
  sortOrder,
  onChange,
}: SortButtonProps) {
  const { t } = useTranslation();
  const [showAll, setShowAll] = useState(false);
  const { everyday, more } = splitSortOptions(options, sortBy);
  const item = ({ key, value }: SortOption): MenuItem => ({
    key,
    label: value,
    checked: key === sortBy,
    onSelect: () => {
      if (key !== sortBy) onChange(key, naturalSortOrder(key));
    },
  });
  const orders = (sortBy ? sortOrdersFor(sortBy) : []).map(
    ({ order, labelKey }): MenuItem => ({
      key: order,
      label: t(labelKey),
      checked: order === sortOrder,
      onSelect: () => sortBy && onChange(sortBy, order),
    }),
  );
  const showMore: MenuItem = {
    key: "more",
    label: t("library.filters.more_sorts"),
    keepOpen: true,
    onSelect: () => setShowAll(true),
  };
  return (
    <Pick
      icon='sort'
      name={t("library.filters.sort_by")}
      value={options.find(({ key }) => key === sortBy)?.value}
      groups={[
        everyday.map(item),
        orders,
        showAll ? more.map(item) : more.length > 0 ? [showMore] : [],
      ]}
    />
  );
}
