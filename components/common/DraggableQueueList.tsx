import { Ionicons } from "@expo/vector-icons";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import type React from "react";
import { useCallback, useMemo, useRef } from "react";
import { TouchableOpacity, View, type ViewInstance } from "react-native";
import {
  DraxHandle,
  DraxProvider,
  SortableContainer,
  SortableItem,
  type SortableReorderEvent,
  useDraxContext,
  useSortableList,
} from "react-native-drax";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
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
  icon: keyof typeof Ionicons.glyphMap;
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
  testID?: string;
  onPressRow: (index: number) => void;
  onRemoveRow: (index: number) => void;
  onMoveRow: (from: number, to: number) => void;
  /** A scrolling parent must stand still meanwhile, or on iOS its own pan takes the drag. */
  onDragActiveChange?: (active: boolean) => void;
}

const ACCENT = Colors.primary;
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
      <View
        onTouchStart={measureRoot}
        className='flex-1 justify-center pl-4 pr-2'
      >
        <Ionicons name='reorder-three' size={20} color='#666' />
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
  testID,
  onPressRow,
  onRemoveRow,
  onMoveRow,
  onDragActiveChange,
}) => {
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
          hoverDraggingStyle={{ backgroundColor: "#2a2a2a" }}
          onDragEnd={endDrag}
          onDragDrop={endDrag}
        >
          <View
            className='flex-row items-center'
            style={{
              opacity: isPast ? 0.5 : 1,
              backgroundColor: isCurrent
                ? "rgba(147, 52, 233, 0.3)"
                : "#121212",
            }}
          >
            {editable && <QueueHandle />}

            <TouchableOpacity
              testID={testID ? `${testID}-row-${item.key}` : undefined}
              onPress={() => index >= 0 && onPressRow(index)}
              disabled={disabled}
              className={`flex-1 flex-row items-center py-3 pr-4 ${editable ? "" : "pl-4"}`}
            >
              <View
                className={`rounded overflow-hidden bg-neutral-800 mr-3 ${
                  artwork === "poster" ? "w-10 h-[60px]" : "w-12 h-12"
                }`}
              >
                {item.imageUrl ? (
                  // A recycled row keeps its cover, the previous queue's after a cast hands it back.
                  <ArtworkImage
                    source={{ uri: item.imageUrl }}
                    style={{ width: "100%", height: "100%" }}
                    contentFit='cover'
                    cachePolicy='memory-disk'
                  />
                ) : (
                  <View className='flex-1 items-center justify-center'>
                    <Ionicons name={icon} size={16} color='#666' />
                  </View>
                )}
              </View>

              <View className='flex-1 mr-2'>
                <Text
                  numberOfLines={1}
                  className={`text-base ${isCurrent ? "text-purple-400 font-semibold" : "text-white"}`}
                >
                  {item.title}
                </Text>
                {!!item.subtitle && (
                  <Text numberOfLines={1} className='text-neutral-500 text-sm'>
                    {item.subtitle}
                  </Text>
                )}
              </View>

              {isCurrent && <Ionicons name={icon} size={16} color={ACCENT} />}

              {editable && (!isCurrent || canRemoveCurrent) && (
                <TouchableOpacity
                  testID={testID ? `${testID}-remove-${item.key}` : undefined}
                  onPress={() => index >= 0 && onRemoveRow(index)}
                  disabled={disabled}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  className='p-2'
                >
                  <Ionicons name='close' size={20} color='#666' />
                </TouchableOpacity>
              )}
            </TouchableOpacity>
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
      testID,
      onPressRow,
      onRemoveRow,
      endDrag,
    ],
  );

  const headerView = header ? (
    <View className='px-4 py-2'>
      <Text className='text-neutral-400 text-xs uppercase tracking-wider'>
        {header}
      </Text>
    </View>
  ) : undefined;
  const emptyView = (
    <View
      className={`items-center justify-center ${scrollable ? "flex-1 py-20" : "py-8"}`}
    >
      <Text className='text-neutral-500'>{emptyText}</Text>
    </View>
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
          ListHeaderComponent={headerView}
          ListEmptyComponent={emptyView}
        />
      </SortableContainer>
    </DraxProvider>
  );
};
