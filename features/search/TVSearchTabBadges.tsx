import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { scaleSize } from "@/utils/scaleSize";

type SearchType = "Library" | "Discover";

export interface TVSearchSortButtons {
  sortValue: string;
  onSortPress: () => void;
  /** The current order's label, left out for a sort that has none. */
  orderValue?: string;
  onOrderPress: () => void;
}

export interface TVSearchTabBadgesProps {
  searchType: SearchType;
  setSearchType: (type: SearchType) => void;
  showDiscover: boolean;
  sortButtons?: TVSearchSortButtons;
}

/** What is searched, and in what order it comes. */
export const TVSearchTabBadges: React.FC<TVSearchTabBadgesProps> = ({
  searchType,
  setSearchType,
  showDiscover,
  sortButtons,
}) => {
  const { t } = useTranslation();
  if (!showDiscover && !sortButtons) return null;

  const tab = (type: SearchType, label: string) => (
    <TVPill
      label={label}
      look={searchType === type ? "chosen" : "bare"}
      onPress={() => setSearchType(type)}
    />
  );
  return (
    <View style={styles.row}>
      {showDiscover ? (
        <View style={styles.group}>
          {tab("Library", t("search.library"))}
          {tab("Discover", t("search.discover"))}
        </View>
      ) : null}
      {sortButtons ? (
        <View style={styles.group}>
          <TVPill
            icon='sort'
            label={sortButtons.sortValue}
            accessibilityLabel={`${t("library.filters.sort_by")}: ${sortButtons.sortValue}`}
            onPress={sortButtons.onSortPress}
          />
          {sortButtons.orderValue ? (
            <TVPill
              label={sortButtons.orderValue}
              accessibilityLabel={`${t("library.filters.sort_order")}: ${sortButtons.orderValue}`}
              onPress={sortButtons.onOrderPress}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: scaleSize(16),
    paddingVertical: scaleSize(16),
    marginBottom: scaleSize(16),
  },
  group: { flexDirection: "row", gap: scaleSize(16) },
});
