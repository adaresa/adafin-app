import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { isLiveTvItem } from "@/utils/jellyfin/media/isLiveTvItem";
import { episodePosition } from "@/utils/media/format";
import { scaleSize } from "@/utils/scaleSize";

/** What is playing: the show and the place in it, over the name. */
export const TVPlayerTitle: FC<{ item: BaseItemDto }> = ({ item }) => {
  const { t } = useTranslation();
  const line =
    item.Type === "Episode"
      ? [
          item.SeriesName,
          episodePosition(t, item.ParentIndexNumber, item.IndexNumber),
        ]
          .filter(Boolean)
          .join(" · ")
      : item.ProductionYear?.toString();
  return (
    <View style={styles.block}>
      {line ? (
        <TVText color='textBody' numberOfLines={1}>
          {line}
        </TVText>
      ) : null}
      <View style={styles.row}>
        <TVText variant='display' numberOfLines={1} style={styles.title}>
          {item.Name}
        </TVText>
        {isLiveTvItem(item) ? (
          <View style={styles.live}>
            <TVText variant='caption'>{t("player.live")}</TVText>
          </View>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  block: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: scaleSize(24) },
  title: { flexShrink: 1 },
  live: {
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(4),
    borderRadius: scaleSize(8),
    backgroundColor: tide.danger,
  },
});
