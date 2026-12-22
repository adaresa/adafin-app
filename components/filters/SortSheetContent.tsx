import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS } from "@/constants/Values";
import { tide } from "@/design/colors";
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

const Check = () => (
  <Ionicons name='checkmark' size={20} color={tide.accentText} />
);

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

  return (
    <SheetScrollView>
      <Text className='font-bold text-2xl mb-3'>
        {t("library.filters.sort_by")}
      </Text>
      <ListGroup>
        {(showAll ? [...everyday, ...more] : everyday).map(({ key, value }) => (
          <ListItem
            key={key}
            title={value}
            onPress={() =>
              key === chosen.sortBy
                ? onClose()
                : choose(key, naturalSortOrder(key))
            }
            accessibilityState={{ selected: key === chosen.sortBy }}
          >
            {key === chosen.sortBy ? <Check /> : null}
          </ListItem>
        ))}
      </ListGroup>
      {!showAll && more.length > 0 ? (
        <TouchableOpacity
          onPress={() => setShowAll(true)}
          accessibilityRole='button'
          className='py-3 px-4'
        >
          <Text className='text-neutral-400'>
            {t("library.filters.more_sorts")}
          </Text>
        </TouchableOpacity>
      ) : null}
      {orders.length > 0 ? (
        <ListGroup className='mt-3' title={t("library.filters.sort_order")}>
          {orders.map(({ order, labelKey }) => (
            <ListItem
              key={order}
              title={t(labelKey)}
              onPress={() => chosen.sortBy && choose(chosen.sortBy, order)}
              accessibilityState={{ selected: order === chosen.sortOrder }}
            >
              {order === chosen.sortOrder ? <Check /> : null}
            </ListItem>
          ))}
        </ListGroup>
      ) : null}
    </SheetScrollView>
  );
};
