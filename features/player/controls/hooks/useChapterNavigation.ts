import type { ChapterInfo } from "@jellyfin/sdk/lib/generated-client";
import { useCallback, useMemo } from "react";
import type { SharedValue } from "react-native-reanimated";
import { ticksToMs } from "@/utils/time";

export interface UseChapterNavigationProps {
  chapters: ChapterInfo[] | null | undefined;
  progress: SharedValue<number>;
  maxMs: number;
  seek: (ms: number) => void;
}

export interface UseChapterNavigationReturn {
  chapters: ChapterInfo[];
  currentChapterIndex: number;
  currentChapter: ChapterInfo | null;
  hasNextChapter: boolean;
  hasPreviousChapter: boolean;
  goToNextChapter: () => void;
  goToPreviousChapter: () => void;
  chapterPositions: number[];
  hasChapters: boolean;
}

// Further into a chapter than this, "previous" restarts it.
const RESTART_THRESHOLD_MS = 3000;

export function useChapterNavigation({
  chapters: rawChapters,
  progress,
  maxMs,
  seek,
}: UseChapterNavigationProps): UseChapterNavigationReturn {
  const chapters = useMemo(() => rawChapters ?? [], [rawChapters]);

  // Percentages, for the tick marks.
  const chapterPositions = useMemo(() => {
    if (!chapters.length || maxMs <= 0) return [];

    return chapters
      .map((chapter) => {
        const positionMs = ticksToMs(chapter.StartPositionTicks);
        return (positionMs / maxMs) * 100;
      })
      .filter((pos) => pos > 0 && pos < 100); // Skip first (0%) and any at the end
  }, [chapters, maxMs]);

  const getCurrentChapterIndex = useCallback((): number => {
    if (!chapters.length) return -1;

    const currentMs = progress.value;
    let currentIndex = -1;

    for (let i = 0; i < chapters.length; i++) {
      const chapterMs = ticksToMs(chapters[i].StartPositionTicks);
      if (chapterMs <= currentMs) {
        currentIndex = i;
      } else {
        break;
      }
    }

    return currentIndex;
  }, [chapters, progress]);

  const currentChapterIndex = getCurrentChapterIndex();

  const currentChapter = useMemo(() => {
    if (currentChapterIndex < 0 || currentChapterIndex >= chapters.length) {
      return null;
    }
    return chapters[currentChapterIndex];
  }, [chapters, currentChapterIndex]);

  const hasNextChapter =
    chapters.length > 0 && currentChapterIndex < chapters.length - 1;
  const hasPreviousChapter = chapters.length > 0 && currentChapterIndex >= 0;

  const goToNextChapter = useCallback(() => {
    const idx = getCurrentChapterIndex();
    if (idx < chapters.length - 1) {
      const nextChapter = chapters[idx + 1];
      const nextMs = ticksToMs(nextChapter.StartPositionTicks);
      progress.value = nextMs;
      seek(nextMs);
    }
  }, [chapters, getCurrentChapterIndex, progress, seek]);

  const goToPreviousChapter = useCallback(() => {
    const idx = getCurrentChapterIndex();
    if (idx < 0) return;

    const currentChapterMs = ticksToMs(chapters[idx].StartPositionTicks);
    const currentMs = progress.value;
    const timeIntoChapter = currentMs - currentChapterMs;

    if (timeIntoChapter > RESTART_THRESHOLD_MS && idx >= 0) {
      progress.value = currentChapterMs;
      seek(currentChapterMs);
    } else if (idx > 0) {
      const prevChapter = chapters[idx - 1];
      const prevMs = ticksToMs(prevChapter.StartPositionTicks);
      progress.value = prevMs;
      seek(prevMs);
    } else {
      progress.value = currentChapterMs;
      seek(currentChapterMs);
    }
  }, [chapters, getCurrentChapterIndex, progress, seek]);

  return {
    chapters,
    currentChapterIndex,
    currentChapter,
    hasNextChapter,
    hasPreviousChapter,
    goToNextChapter,
    goToPreviousChapter,
    chapterPositions,
    hasChapters: chapters.length > 0,
  };
}
