import type { ChapterInfo } from "@jellyfin/sdk/lib/generated-client";
import { type FC, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, useWindowDimensions } from "react-native";
import {
  currentChapterIndex,
  formatChapterTime,
  sortedChapters,
} from "@/utils/chapters";
import { PLAYER_CHROME } from "../constants";
import { listStart } from "./listStart";
import { OptionRow } from "./OptionRow";
import { usePanelEndPadding } from "./PlayerPanel";

export const ChaptersPanel: FC<{
  chapters: ChapterInfo[] | null | undefined;
  positionMs: number;
  onSeek: (positionMs: number) => void;
}> = ({ chapters, positionMs, onSeek }) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const { fontScale, height: windowHeight } = useWindowDimensions();
  const entries = useMemo(() => sortedChapters(chapters), [chapters]);
  const current = currentChapterIndex(positionMs, chapters);
  const rowHeight = PLAYER_CHROME.TARGET * Math.max(1, fontScale);

  return (
    <FlatList
      accessibilityRole='radiogroup'
      data={entries}
      keyExtractor={(entry, index) => `${entry.positionMs}-${index}`}
      {...listStart({
        index: current - 1,
        count: entries.length,
        rowHeight,
        windowHeight,
      })}
      getItemLayout={(_, index) => ({
        length: rowHeight,
        offset: rowHeight * index,
        index,
      })}
      contentContainerStyle={{ paddingBottom: end }}
      renderItem={({ item, index }) => (
        <OptionRow
          height={rowHeight}
          label={
            item.chapter.Name ||
            t("chapters.chapter_number", { number: index + 1 })
          }
          value={formatChapterTime(item.positionMs)}
          selected={index === current}
          onPress={() => onSeek(item.positionMs)}
        />
      )}
    />
  );
};
