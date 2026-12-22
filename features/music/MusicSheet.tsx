import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { type ReactNode, useRef } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { SheetModal } from "@/components/common/SheetModal";
import { SHEET_MAX_HEIGHT_RATIO } from "@/constants/Values";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout } from "@/design/space";
import {
  renderSheetBackdrop,
  useCloseOnSheetDismiss,
} from "@/features/music/sheet";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";

/** Google's touch target; Apple's is smaller. */
const ROW_HEIGHT = 48;

/** Music's bottom sheet: as tall as what is in it, and scrolling once that is most of the screen. */
export function MusicSheet({
  open,
  setOpen,
  children,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  const ref = useRef<BottomSheetModal>(null);
  const { height } = useWindowDimensions();
  const onDismiss = useSheetOpenState(ref, open);
  const onChange = useCloseOnSheetDismiss(setOpen);
  return (
    <SheetModal
      ref={ref}
      onDismiss={onDismiss}
      onChange={onChange}
      enableDynamicSizing
      maxDynamicContentSize={height * SHEET_MAX_HEIGHT_RATIO}
      backdropComponent={renderSheetBackdrop}
      backgroundStyle={{ backgroundColor: tide.sheet }}
      handleIndicatorStyle={{ backgroundColor: tide.text3 }}
      keyboardBehavior='interactive'
      keyboardBlurBehavior='restore'
    >
      <SheetScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps='handled'
      >
        {children}
      </SheetScrollView>
    </SheetModal>
  );
}

export interface SheetActionProps {
  icon: TideIconName;
  label: string;
  /** Left out for a line that only informs. */
  onPress?: () => void;
  busy?: boolean;
  danger?: boolean;
  /** The glyph in accent: a favorite. */
  active?: boolean;
}

/** One thing to do, as a row with its glyph. */
export function SheetAction({
  icon,
  label,
  onPress,
  busy,
  danger,
  active,
}: SheetActionProps) {
  const inert = !onPress || busy;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inert}
      highlight={tide.surface2}
      accessibilityRole={onPress ? "button" : "text"}
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(inert), busy }}
      style={styles.row}
    >
      <View style={styles.icon}>
        {busy ? (
          <ActivityIndicator size='small' color={tide.text2} />
        ) : (
          <TideIcon
            name={icon}
            size={21}
            color={danger ? tide.danger : active ? tide.accentText : tide.text2}
          />
        )}
      </View>
      <TideText
        variant='bodySmall'
        color={danger ? "danger" : inert ? "text2" : "text"}
        style={styles.label}
      >
        {label}
      </TideText>
    </PressableScale>
  );
}

/** The line between two groups of rows. */
export function SheetDivider() {
  return <View style={styles.divider} />;
}

const styles = StyleSheet.create({
  // Rows run edge to edge and bring their own margins.
  content: { paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    minHeight: ROW_HEIGHT,
    paddingVertical: 8,
    paddingHorizontal: layout.screenMargin,
  },
  icon: { width: 26, alignItems: "center" },
  label: { flex: 1 },
  divider: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginVertical: 8,
    marginHorizontal: layout.screenMargin,
  },
});
