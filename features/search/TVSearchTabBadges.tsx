import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { scaleSize } from "@/utils/scaleSize";

type SearchType = "Library" | "Discover";

export interface TVSearchSort {
  /** The sort chosen now. */
  label: string;
  onPress: () => void;
}

export interface TVSearchTabBadgesProps {
  searchType: SearchType;
  setSearchType: (type: SearchType) => void;
  showDiscover: boolean;
  sort?: TVSearchSort;
}

/** What is searched, and in what order it comes. */
export const TVSearchTabBadges: React.FC<TVSearchTabBadgesProps> = ({
  searchType,
  setSearchType,
  showDiscover,
  sort,
}) => {
  const { t } = useTranslation();
  if (!showDiscover && !sort) return null;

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
      {sort ? (
        <TVPill
          icon='sort'
          label={sort.label}
          accessibilityLabel={`${t("library.filters.sort_by")}: ${sort.label}`}
          onPress={sort.onPress}
        />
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
