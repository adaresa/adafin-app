import { FlashList, type FlashListRef } from "@shopify/flash-list";
import type React from "react";
import { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View, type ViewInstance } from "react-native";
import {
  DraxHandle,
  DraxProvider,
  SortableContainer,
  SortableItem,
  type SortableReorderEvent,
  useDraxContext,
  useSortableList,
} from "react-native-drax";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii, sizes } from "@/design/space";
import { AnimatedEqualizer } from "@/features/music/AnimatedEqualizer";
import { ArtworkImage } from "@/features/music/ArtworkImage";

export interface QueueRow {
  /** Stable while the row moves. */
  key: string;
  title: string;
  subtitle?: string;
  imageUrl?: string | null;
}

interface Props {
  rows: QueueRow[];
  currentIndex: number;
  artwork?: "square" | "poster";
  /** In place of a missing picture. */
  icon: TideIconName;
  header?: string;
  emptyText: string;
  /** Off inside a parent that scrolls: every row is laid out and the parent scrolls,
   * the one nesting React Native accepts for a virtualized list. */
  scrollable?: boolean;
  disabled?: boolean;
  /** Music cannot drop its own track. */
  canRemoveCurrent?: boolean;
  /** Off while rows cannot change, as while a Cast receiver plays the music queue. */
  editable?: boolean;
  /** Whether the current row plays, for its bars. */
  playing?: boolean;
  testID?: string;
  onPressRow: (index: number) => void;
  onRemoveRow: (index: number) => void;
  onMoveRow: (from: number, to: number) => void;
  /** A scrolling parent must stand still meanwhile, or on iOS its own pan takes the drag. */
  onDragActiveChange?: (active: boolean) => void;
}

/** Rows are rounded, so they stand off the edge. */
const ROW_MARGIN = 8;
/** The drag starts on the handle at once, so the rest of the row stays free to scroll and press. */
const HANDLE_DRAG_DELAY_MS = 0;

// Module level: drax resets the rows when this changes, mid-drag too.
const rowKey = (row: QueueRow) => row.key;

/** drax measures the provider's position on layout only, so in a scrolling sheet a
 * drag lands off by the distance scrolled: a touch on the handle measures it again.
 * The handle sits beside the row's touchable so a tap does not press the row. */
const QueueHandle: React.FC = () => {
  const { rootViewRef, rootOffsetSV } = useDraxContext();
  const measureRoot = useCallback(() => {
    rootViewRef.current?.measure((_x, _y, _width, _height, pageX, pageY) => {
      rootOffsetSV.value = { x: pageX, y: pageY };
    });
  }, [rootViewRef, rootOffsetSV]);

  return (
    <DraxHandle style={{ alignSelf: "stretch" }}>
      <View onTouchStart={measureRoot} style={styles.handle}>
        <TideIcon name='reorder' size={19} color={tide.text3} />
      </View>
    </DraxHandle>
  );
};

/** The music queue, shared with SyncPlay's: drag to reorder, a button to remove. */
export const DraggableQueueList: React.FC<Props> = ({
  rows,
  currentIndex,
  artwork = "square",
  icon,
  header,
  emptyText,
  scrollable = true,
  disabled = false,
  canRemoveCurrent = false,
  editable = true,
  playing = false,
  testID,
  onPressRow,
  onRemoveRow,
  onMoveRow,
  onDragActiveChange,
}) => {
  const { t } = useTranslation();
  const listRef = useRef<FlashListRef<QueueRow>>(null);
  const columnRef = useRef<ViewInstance>(null);
  const draggingRef = useRef(false);

  // Reported once per drag, from whichever end drax calls first.
  const setDragging = useCallback(
    (active: boolean) => {
      if (draggingRef.current === active) return;
      draggingRef.current = active;
      onDragActiveChange?.(active);
    },
    [onDragActiveChange],
  );
  const endDrag = useCallback(() => setDragging(false), [setDragging]);

  const sortable = useSortableList({
    data: rows,
    keyExtractor: rowKey,
    longPressDelay: HANDLE_DRAG_DELAY_MS,
    lockToMainAxis: true,
    onReorder: ({ fromIndex, toIndex }: SortableReorderEvent<QueueRow>) => {
      if (fromIndex !== toIndex) onMoveRow(fromIndex, toIndex);
    },
    onDragStart: () => setDragging(true),
    // The list hears only of a drop inside it; the row's own end covers one outside.
    onDragEnd: endDrag,
  });

  // drax leaves its rendered copy in the old order after a drop, so a row finds its
  // queue index by key, not by where drax renders it.
  const indexByKey = useMemo(
    () => new Map(rows.map((item, index) => [item.key, index])),
    [rows],
  );
  const currentKey = rows[currentIndex]?.key;

  const row = useCallback(
    (item: QueueRow, slot: number) => {
      const index = indexByKey.get(item.key) ?? -1;
      const isCurrent = item.key === currentKey;
      const isPast = index < currentIndex;

      return (
        <SortableItem
          sortable={sortable}
          index={slot}
          dragHandle
          draggable={!disabled && editable}
          hoverDraggingStyle={styles.lifted}
          onDragEnd={endDrag}
          onDragDrop={endDrag}
        >
          <View
            style={[
              styles.row,
              isPast && styles.past,
              isCurrent && styles.current,
            ]}
          >
            <Pressable
              testID={testID ? `${testID}-row-${item.key}` : undefined}
              onPress={() => index >= 0 && onPressRow(index)}
              disabled={disabled}
              accessibilityRole='button'
              accessibilityState={{ selected: isCurrent, disabled }}
              style={({ pressed }) => [styles.main, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.artwork,
                  artwork === "poster" ? styles.poster : styles.square,
                ]}
              >
                {item.imageUrl ? (
                  // A recycled row keeps its cover, the previous queue's after a cast hands it back.
                  <ArtworkImage
                    source={{ uri: item.imageUrl }}
                    style={StyleSheet.absoluteFill}
                    contentFit='cover'
                    cachePolicy='memory-disk'
                  />
                ) : (
                  <TideIcon name={icon} size={18} color={tide.text3} />
                )}
              </View>
              <View style={styles.text}>
                <TideText
                  variant='rowTitle'
                  color={isCurrent ? "accentText" : "text"}
                  numberOfLines={1}
                >
                  {item.title}
                </TideText>
                {item.subtitle ? (
                  <TideText
                    variant='secondary'
                    color='text2'
                    numberOfLines={1}
                    style={styles.subtitle}
                  >
                    {item.subtitle}
                  </TideText>
                ) : null}
              </View>
              {isCurrent ? <AnimatedEqualizer playing={playing} /> : null}
            </Pressable>

            {editable && (!isCurrent || canRemoveCurrent) ? (
              <Pressable
                testID={testID ? `${testID}-remove-${item.key}` : undefined}
                onPress={() => index >= 0 && onRemoveRow(index)}
                disabled={disabled}
                accessibilityRole='button'
                accessibilityLabel={t("music.remove_from_queue", {
                  name: item.title,
                })}
                style={({ pressed }) => [
                  styles.remove,
                  pressed && styles.pressed,
                ]}
              >
                <TideIcon name='close' size={16} color={tide.text3} />
              </Pressable>
            ) : null}
            {editable ? <QueueHandle /> : null}
          </View>
        </SortableItem>
      );
    },
    [
      sortable,
      indexByKey,
      currentKey,
      currentIndex,
      disabled,
      canRemoveCurrent,
      editable,
      icon,
      artwork,
      playing,
      t,
      testID,
      onPressRow,
      onRemoveRow,
      endDrag,
    ],
  );

  const headerView = header ? (
    <TideText variant='eyebrow' color='text2' style={styles.header}>
      {header}
    </TideText>
  ) : undefined;
  const emptyView = (
    <TideText variant='bodySmall' color='text2' style={styles.empty}>
      {emptyText}
    </TideText>
  );

  if (!scrollable) {
    return (
      <DraxProvider>
        <SortableContainer sortable={sortable} scrollRef={columnRef}>
          <View ref={columnRef} testID={testID}>
            {headerView}
            {rows.length === 0
              ? emptyView
              : sortable.data.map((item, index) => (
                  <View key={sortable.stableKeyExtractor(item, index)}>
                    {row(item, index)}
                  </View>
                ))}
          </View>
        </SortableContainer>
      </DraxProvider>
    );
  }

  return (
    <DraxProvider style={{ flex: 1 }}>
      <SortableContainer
        sortable={sortable}
        scrollRef={listRef}
        style={{ flex: 1 }}
      >
        <FlashList
          ref={listRef}
          testID={testID}
          data={sortable.data}
          keyExtractor={sortable.stableKeyExtractor}
          onScroll={sortable.onScroll}
          onContentSizeChange={sortable.onContentSizeChange}
          renderItem={({ item, index }) => row(item, index)}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.list}
          ListHeaderComponent={headerView}
          ListEmptyComponent={emptyView}
        />
      </SortableContainer>
    </DraxProvider>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: radii.group,
    marginHorizontal: ROW_MARGIN,
  },
  past: { opacity: 0.5 },
  current: { backgroundColor: withAlpha(tide.text, 0.07) },
  /** The row under the finger, over the others: not see-through. */
  lifted: { backgroundColor: tide.surface2, borderRadius: radii.group },
  main: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingVertical: 7,
    paddingHorizontal: layout.screenMargin - ROW_MARGIN,
  },
  pressed: { opacity: 0.6 },
  artwork: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderRadius: radii.imageSmall,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
    backgroundColor: tide.surface2,
  },
  square: { width: 46, height: 46 },
  poster: { width: 40, height: 60 },
  text: { flex: 1, minWidth: 0 },
  subtitle: { marginTop: 1 },
  remove: {
    width: sizes.minTarget,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  handle: {
    flex: 1,
    width: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 8,
    paddingBottom: 10,
  },
  empty: { textAlign: "center", padding: 32 },
  list: { paddingBottom: 16 },
});
