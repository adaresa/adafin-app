import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetFlatList,
  type BottomSheetFlatListMethods,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import {
  type ReactElement,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { BackHandler, Platform, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { SheetHeader } from "@/adafin/design/components/SheetHeader";
import { UnitSeparator } from "@/adafin/design/components/UnitRow";
import { aspect, hairline, layout, sizes } from "@/adafin/design/space";
import { useSheetContentPadding } from "@/components/common/SheetContent";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";

/**
 * One detent: gorhom holds a list at the top while its sheet is below its
 * highest snap point, so with a second detent the list could not open on
 * the current unit (M14, emulator).
 */
const SNAP_POINTS = ["88%"];

/**
 * A unit row's height while its thumbnail is the tallest thing in it (up to
 * about 1.3× text), so the list can open on the current unit at once.
 */
const ROW_HEIGHT =
  sizes.unitThumbWidth / aspect.landscape + 2 * layout.rowPadding;
const FIXED_ROWS_MAX_FONT_SCALE = 1.3;
/** The current unit sits a little below the sheet's top, not under it. */
const CURRENT_VIEW_POSITION = 0.25;

export interface UnitsSheetProps<T> {
  open: boolean;
  onClose: () => void;
  /** "Chapters", "Episodes". */
  title: string;
  /** The title's name above it. */
  eyebrow?: string;
  items: readonly T[];
  keyOf: (item: T) => string;
  /** The unit open right now: the list opens scrolled to it. */
  currentKey?: string;
  /** One unit row (`UnitRow`, or a row built on it). */
  renderRow: (item: T, current: boolean) => ReactElement;
}

/**
 * The Chapters / Episodes sheet (design brief §4.6: "the same
 * Chapters/Episodes sheet component"): the M11 unit rows in a sheet over the
 * reader or the player, opened on the current unit. Rows say read, in
 * progress or new, and downloaded, as on the detail page; a tap jumps to the
 * unit (the caller closes the sheet as it leaves).
 *
 * Its own modal with `useSheetOpenState`, as the request sheet: upstream's
 * global sheet, closed from inside, can leave gorhom unable to present again
 * (learned fact `bottom-sheet-dismiss-before-present`).
 */
export function UnitsSheet<T>({
  open,
  onClose,
  title,
  eyebrow,
  items,
  keyOf,
  currentKey,
  renderRow,
}: UnitsSheetProps<T>) {
  const ref = useRef<BottomSheetModal>(null);
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const padding = useSheetContentPadding();
  const onDismiss = useSheetOpenState(ref, open);

  // Android's back closes the sheet before it leaves the page.
  useEffect(() => {
    if (Platform.OS !== "android" || !open) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onClose();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open, onClose]);

  const currentIndex = useMemo(
    () =>
      currentKey === undefined
        ? -1
        : items.findIndex((item) => keyOf(item) === currentKey),
    [items, keyOf, currentKey],
  );

  // The list scrolls to the current unit once the sheet has settled: gorhom
  // holds its list at the top while the sheet is still moving, which also
  // swallows initialScrollIndex (M14, emulator). Rows of a known height make
  // the scroll exact at once; larger text makes them grow, and the list then
  // gets there as the rows are drawn.
  const fixedRows = fontScale <= FIXED_ROWS_MAX_FONT_SCALE;
  const getItemLayout = useCallback(
    (_: ArrayLike<T> | null | undefined, index: number) => ({
      length: ROW_HEIGHT + hairline.width,
      offset: (ROW_HEIGHT + hairline.width) * index,
      index,
    }),
    [],
  );
  const listRef = useRef<BottomSheetFlatListMethods>(null);
  const scrolledFor = useRef<number | null>(null);
  const settled = useRef(false);
  const scrollToCurrent = useCallback(() => {
    if (!settled.current) return;
    if (currentIndex < 0 || scrolledFor.current === currentIndex) return;
    scrolledFor.current = currentIndex;
    listRef.current?.scrollToIndex({
      index: currentIndex,
      animated: false,
      viewPosition: CURRENT_VIEW_POSITION,
    });
  }, [currentIndex]);
  useEffect(() => {
    if (open) return;
    scrolledFor.current = null;
    settled.current = false;
  }, [open]);

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
  );

  return (
    <BottomSheetModal
      ref={ref}
      snapPoints={SNAP_POINTS}
      enableDynamicSizing={false}
      topInset={insets.top}
      enablePanDownToClose
      onChange={(index) => {
        settled.current = index >= 0;
        scrollToCurrent();
      }}
      onDismiss={() => {
        onDismiss();
        onClose();
      }}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: tide.sheet }}
      handleIndicatorStyle={{ backgroundColor: tide.text3 }}
      stackBehavior='push'
    >
      <SheetHeader title={title} eyebrow={eyebrow} onClose={onClose} />
      {/* The modal mounts its content only while presented. */}
      <BottomSheetFlatList
        ref={listRef}
        data={items as T[]}
        keyExtractor={keyOf}
        ItemSeparatorComponent={UnitSeparator}
        getItemLayout={fixedRows ? getItemLayout : undefined}
        // Windowed: a series runs to hundreds of chapters.
        initialNumToRender={12}
        windowSize={7}
        onContentSizeChange={scrollToCurrent}
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          listRef.current?.scrollToOffset({
            offset: index * averageItemLength,
            animated: false,
          });
          // Try again once the rows around there are drawn.
          scrolledFor.current = null;
        }}
        contentContainerStyle={{
          paddingBottom: padding.paddingBottom,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        }}
        renderItem={({ item }) =>
          renderRow(
            item,
            currentKey !== undefined && keyOf(item) === currentKey,
          )
        }
      />
    </BottomSheetModal>
  );
}
