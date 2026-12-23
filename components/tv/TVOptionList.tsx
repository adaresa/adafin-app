import { type FC, Fragment, useEffect, useRef, useState } from "react";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  type ViewInstance,
} from "react-native";
import { TV_SNAPS } from "@/constants/TVScroll";
import { TVSheetTiming } from "@/constants/TVSheet";
import type { TVOptionItem } from "@/utils/atoms/tvOptionModal";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";
import { TV_OPTION_ROW_HEIGHT, TVOptionRow } from "./TVOptionRow";
import { TVText } from "./TVText";

/**
 * Above this many options the list virtualizes. Well clear of the
 * app-language list (28), so only Jellyfin's culture lists (~200) do.
 */
const VIRTUALIZE_ABOVE = 60;
/** Rows over the chosen one, so it shows that there is more above. */
const ROWS_ABOVE = 3;

/** The rows of a TVSidePanel; the focus starts on the chosen one, the last where each section has its own. */
export const TVOptionList: FC<{
  options: TVOptionItem[];
  onPick: (option: TVOptionItem) => void;
  /** The row to start on, where that is not the chosen one. */
  startAt?: number;
}> = ({ options, onPick, startAt }) => {
  const firstRef = useRef<ViewInstance>(null);
  // Settled on opening: where several can be chosen, a pick must not move the focus.
  const [start] = useState(
    () =>
      startAt ??
      Math.max(
        options.findLastIndex((option) => option.selected),
        0,
      ),
  );

  useEffect(() => {
    const timer = setTimeout(
      () => requestTVFocus(firstRef.current),
      TVSheetTiming.focusDelayMs,
    );
    return () => clearTimeout(timer);
  }, []);

  const row = (option: TVOptionItem, index: number) => (
    <TVOptionRow
      ref={index === start ? firstRef : undefined}
      label={option.label}
      sublabel={option.sublabel}
      icon={option.icon}
      detail={option.detail}
      selected={option.selected}
      leads={!!option.page}
      hasTVPreferredFocus={index === start}
      onPress={() => onPick(option)}
    />
  );

  if (options.length > VIRTUALIZE_ABOVE) {
    return (
      <FlatList
        {...TV_SNAPS}
        data={options}
        contentContainerStyle={styles.content}
        keyExtractor={(_, index) => String(index)}
        showsVerticalScrollIndicator={false}
        initialScrollIndex={Math.max(0, start - ROWS_ABOVE)}
        getItemLayout={(_, index) => ({
          length: TV_OPTION_ROW_HEIGHT,
          offset: TV_OPTION_ROW_HEIGHT * index,
          index,
        })}
        // A generous buffer: focus landing on an unmounted row drops to the overlay.
        initialNumToRender={24}
        windowSize={11}
        removeClippedSubviews={false}
        renderItem={({ item, index }) => row(item, index)}
      />
    );
  }

  return (
    <ScrollView
      {...TV_SNAPS}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {options.map((option, index) => (
        <Fragment key={index}>
          {option.section ? (
            <TVText
              variant='heading'
              color='text2'
              style={[styles.section, index > 0 && styles.nextSection]}
            >
              {option.section}
            </TVText>
          ) : null}
          {row(option, index)}
        </Fragment>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  content: { paddingBottom: scaleSize(64) },
  section: {
    paddingHorizontal: scaleSize(56),
    paddingBottom: scaleSize(8),
  },
  nextSection: { paddingTop: scaleSize(36) },
});
