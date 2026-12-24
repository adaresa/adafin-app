import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MANHWA_READER_TOGGLE_BAND } from "@/constants/Manhwa";
import { tide } from "@/design/colors";
import { useTideHaptic } from "@/design/haptics";
import { ChapterDownloadControl } from "@/features/detail/manhwa/ChapterRow";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { ChaptersSheet } from "./ChaptersSheet";
import { chapterEnd } from "./chapterEnd";
import { EndOfChapter } from "./EndOfChapter";
import { PageView } from "./PageView";
import { pageHeight, type ReaderPage, readingPosition } from "./pages";
import { ReaderChrome } from "./ReaderChrome";
import { type ReaderStripProps, useReaderChapter } from "./useReaderChapter";
import { useReaderStatusBar } from "./useReaderStatusBar";

/** A page as wide as a computer's window would show a slice of a panel. */
const MAX_PAGE_WIDTH = Platform.OS === "web" ? 760 : Number.POSITIVE_INFINITY;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: tide.reader },
  column: {
    width: "100%",
    maxWidth: Platform.OS === "web" ? MAX_PAGE_WIDTH : undefined,
    alignSelf: "center",
  },
});

/** Room to scroll the end card clear of the bottom bar. */
const END_BOTTOM_ROOM = 140;

export const ReaderStrip: React.FC<ReaderStripProps> = (props) => {
  const {
    localUriOf,
    onDownload,
    source,
    isDownloaded,
    chaptersSheet,
    bookId,
    pages,
    chapter,
    title,
    seriesTitle,
    previous,
    next,
    onChapterFailure,
  } = props;
  const reading = useReaderChapter(props);
  const {
    count,
    pageCount,
    openedAt,
    position,
    shownPage,
    moveTo,
    onUserScroll,
    leaveTo,
    urlOf,
    retryEpoch,
    measured,
  } = reading;
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const pageWidth = Math.min(windowWidth, MAX_PAGE_WIDTH);
  const listRef = useRef<FlashListRef<ReaderPage>>(null);

  const [chromeVisible, setChromeVisible] = useState(true);
  useReaderStatusBar(chromeVisible);
  const [chaptersOpen, setChaptersOpen] = useState(false);

  // Once, and not for a chapter that opened at its last page.
  const doneHaptic = useTideHaptic("done");
  const finishedRef = useRef(openedAt >= count);
  useEffect(() => {
    if (count === 0 || position < count || finishedRef.current) return;
    finishedRef.current = true;
    doneHaptic();
  }, [position, count, doneHaptic]);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const list = listRef.current;
      if (!list) return;
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      moveTo(
        readingPosition(
          (index) => list.getLayout(index),
          count,
          contentOffset.y,
          layoutMeasurement.height,
        ),
      );
    },
    [count, moveTo],
  );

  const onTap = useCallback(
    (pageY: number) => {
      const band = (windowHeight * MANHWA_READER_TOGGLE_BAND) / 2;
      const middle = windowHeight / 2;
      if (pageY >= middle - band && pageY <= middle + band) {
        setChromeVisible((visible) => !visible);
      }
    },
    [windowHeight],
  );

  const extraData = useMemo(
    () => ({ measured, retryEpoch, windowWidth }),
    [measured, retryEpoch, windowWidth],
  );

  const seek = (page: number) => {
    const target = reading.seek(page);
    if (target) {
      listRef.current?.scrollToIndex({ index: target - 1, animated: false });
    }
  };

  const openFromSheet = (target: Chapter) => {
    setChaptersOpen(false);
    if (target.id !== bookId) leaveTo(target);
  };

  const footer = (
    <EndOfChapter
      end={chapterEnd({ chapter, next, source, isDownloaded })}
      number={chapter?.number}
      seriesTitle={seriesTitle}
      bottomInset={insets.bottom + END_BOTTOM_ROOM}
      onNext={(target) => leaveTo(target)}
      onBack={() => leaveTo(undefined)}
    />
  );

  return (
    <View style={styles.root}>
      <FlashList
        ref={listRef}
        data={pages}
        keyExtractor={(page) => String(page.number)}
        initialScrollIndex={openedAt > 1 ? openedAt - 1 : undefined}
        // Only about one screen beyond the viewport is mounted and decoded.
        drawDistance={windowHeight}
        extraData={extraData}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onScrollBeginDrag={() => {
          onUserScroll();
          setChromeVisible(false);
        }}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={<View style={styles.column}>{footer}</View>}
        renderItem={({ item }) => {
          const uri = urlOf(item);
          return (
            // A recycled cell must not keep another page's retry state.
            <View key={item.number} style={styles.column}>
              <PageView
                page={item}
                count={pageCount}
                uri={uri}
                localUri={localUriOf?.(item)}
                width={pageWidth}
                height={pageHeight(item, pageWidth, measured[item.number])}
                viewportHeight={windowHeight}
                loader={reading.loader}
                imageHeaders={reading.imageHeaders}
                probe={reading.probe}
                retryEpoch={retryEpoch}
                onChapterFailure={onChapterFailure}
                onMeasured={reading.onMeasured}
                onTap={onTap}
              />
            </View>
          );
        }}
      />
      <ReaderChrome
        visible={chromeVisible}
        title={title}
        subtitle={seriesTitle}
        position={shownPage}
        count={pageCount}
        onBack={() => leaveTo(undefined)}
        previous={
          previous
            ? { number: previous.number, onPress: () => leaveTo(previous) }
            : undefined
        }
        next={
          next
            ? { number: next.number, onPress: () => leaveTo(next) }
            : undefined
        }
        onChapters={
          chaptersSheet && chapter ? () => setChaptersOpen(true) : undefined
        }
        onSeek={seek}
        download={
          onDownload ? (
            <ChapterDownloadControl bookId={bookId} onPress={onDownload} />
          ) : undefined
        }
      />
      {chaptersSheet && chapter ? (
        <ChaptersSheet
          open={chaptersOpen}
          onClose={() => setChaptersOpen(false)}
          chapters={chaptersSheet.chapters}
          currentId={bookId}
          position={shownPage}
          count={pageCount}
          series={chaptersSheet.series}
          seriesRef={chaptersSheet.seriesRef}
          cardOptions={chaptersSheet.cardOptions}
          onOpen={openFromSheet}
          onMenu={chaptersSheet.onMenu}
        />
      ) : null}
    </View>
  );
};
