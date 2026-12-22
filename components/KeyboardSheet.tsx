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

interface KeyboardSheetProps {
  sheetRef: RefObject<BottomSheetModal | null>;
  title: string;
  subtitle?: string;
  onClose: () => void;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  children: ReactNode;
}

/**
 * The sheets of signing in and of its codes: a serif title, a close button
 * and the content's own height, lifted over the keyboard.
 */
export const KeyboardSheet: React.FC<KeyboardSheetProps> = ({
  sheetRef,
  title,
  subtitle,
  onClose,
  onChange,
  onDismiss,
  children,
}) => {
  const insets = useSafeAreaInsets();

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
      enableDynamicSizing
      handleIndicatorStyle={styles.handle}
      backgroundStyle={styles.sheet}
      backdropComponent={renderBackdrop}
      // Android draws edge to edge, so the keyboard covers the sheet there too
      // and gorhom's default input mode lifts it, as on an iPhone.
      keyboardBehavior='interactive'
      keyboardBlurBehavior='restore'
      // At its tallest it ends below the clock, so its round top shows.
      topInset={insets.top}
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
