import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuDivider, MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
import { FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS } from "@/constants/Values";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import {
  naturalSortOrder,
  sortOrdersFor,
  splitSortOptions,
} from "@/features/watch/library/sortOption";
import type {
  SortByOption,
  SortOption,
  SortOrderOption,
} from "@/utils/atoms/filters";

export interface SortSheetContentProps {
  options: readonly SortOption[];
  sortBy: SortByOption | undefined;
  sortOrder: SortOrderOption | undefined;
  onChange: (sortBy: SortByOption, sortOrder: SortOrderOption) => void;
  onClose: () => void;
}

/**
 * What to sort by and which way, in one sheet. A new sort starts in its
 * natural order, so one tap is enough for "newest first".
 */
export const SortSheetContent = ({
  options,
  sortBy,
  sortOrder,
  onChange,
  onClose,
}: SortSheetContentProps) => {
  const { t } = useTranslation();
  // The modal keeps its content as a snapshot, so the choice shows from here.
  const [chosen, setChosen] = useState({ sortBy, sortOrder });
  const [showAll, setShowAll] = useState(false);
  // Split by what the sheet opened with: a tap must not move the rows.
  const { everyday, more } = splitSortOptions(options, sortBy);
  const orders = chosen.sortBy ? sortOrdersFor(chosen.sortBy) : [];

  const choose = (by: SortByOption, order: SortOrderOption) => {
    setChosen({ sortBy: by, sortOrder: order });
    onChange(by, order);
    setTimeout(onClose, FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS);
  };

  const sortRow = ({ key, value }: SortOption) => (
    <MenuRow
      key={key}
      label={value}
      selected={key === chosen.sortBy}
      onPress={() =>
        key === chosen.sortBy ? onClose() : choose(key, naturalSortOrder(key))
      }
    />
  );

  return (
    <SheetScrollView>
      <MenuTitle>{t("library.filters.sort_by")}</MenuTitle>
      {everyday.map(sortRow)}
      {orders.length > 0 ? (
        <>
          <MenuDivider />
          {orders.map(({ order, labelKey }) => (
            <MenuRow
              key={order}
              label={t(labelKey)}
              // Two sets of choices with only a line between them.
              accessibilityLabel={`${t("library.filters.sort_order")}: ${t(labelKey)}`}
              selected={order === chosen.sortOrder}
              onPress={() => chosen.sortBy && choose(chosen.sortBy, order)}
            />
          ))}
        </>
      ) : null}
      {more.length > 0 ? <MenuDivider /> : null}
      {showAll ? (
        more.map(sortRow)
      ) : more.length > 0 ? (
        <MenuRow
          label={t("library.filters.more_sorts")}
          onPress={() => setShowAll(true)}
          trailing={
            <TideIcon name='chevronDown' size={20} color={tide.text3} />
          }
        />
      ) : null}
    </SheetScrollView>
  );
};
