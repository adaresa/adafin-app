import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import type { ReactNode, RefObject } from "react";
import { useCallback } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/common/SheetModal";
import { tide } from "@/design/colors";
import { SheetHeader } from "@/design/components/SheetHeader";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";

const isAndroid = Platform.OS === "android";
const FULL_HEIGHT = ["100%"];

interface KeyboardSheetProps {
  sheetRef: RefObject<BottomSheetModal | null>;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  /** Without a field to type in, the sheet is as tall as its content on Android too. */
  typing?: boolean;
  children: ReactNode;
}

/**
 * The sheets of signing in and of its codes: a serif title, a close button
 * and the content's own height. On Android a sheet that is typed in is full
 * height, where the keyboard resizes it.
 */
export const KeyboardSheet: React.FC<KeyboardSheetProps> = ({
  sheetRef,
  title,
  subtitle,
  onClose,
  onChange,
  onDismiss,
  typing = true,
  children,
}) => {
  const insets = useSafeAreaInsets();
  const fullHeight = isAndroid && typing;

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
    <SheetModal
      ref={sheetRef}
      // iOS groups the sheet by default, hiding its controls from a screen reader.
      accessible={Platform.OS === "ios" ? false : undefined}
      onDismiss={onDismiss}
      onChange={onChange}
      enableDynamicSizing={!fullHeight}
      snapPoints={fullHeight ? FULL_HEIGHT : undefined}
      handleIndicatorStyle={styles.handle}
      backgroundStyle={styles.sheet}
      backdropComponent={renderBackdrop}
      keyboardBehavior={fullHeight ? "fillParent" : "interactive"}
      keyboardBlurBehavior='restore'
      android_keyboardInputMode='adjustResize'
      // Full height ends below the clock, so the sheet's round top shows.
      topInset={fullHeight ? insets.top : undefined}
    >
      <BottomSheetView
        style={{
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom + 16,
        }}
      >
        <SheetHeader title={title} onClose={onClose} />
        <View style={styles.content}>
          {subtitle ? (
            <TideText variant='bodySmall' color='text2' style={styles.subtitle}>
              {subtitle}
            </TideText>
          ) : null}
          {children}
        </View>
      </BottomSheetView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  handle: { backgroundColor: tide.text3 },
  sheet: { backgroundColor: tide.sheet },
  content: { paddingHorizontal: layout.screenMargin },
  subtitle: { marginBottom: 20 },
});
