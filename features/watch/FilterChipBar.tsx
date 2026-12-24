import type { ReactElement } from "react";
import { FlatList } from "react-native";

// The filter bar brings this gap as its own padding; a tab without one leaves it itself.
export const LIST_HEADER_GAP = 16;

export interface FilterChip {
  key: string;
  component: ReactElement | null;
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
