import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import type { ReactNode, RefObject } from "react";
import { useCallback, useMemo } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/common/SheetModal";

const isAndroid = Platform.OS === "android";

/** The account sheets' bottom sheet: full height on Android, where the keyboard resizes it. */
export const KeyboardSheet: React.FC<{
  sheetRef: RefObject<BottomSheetModal | null>;
  iosSnapPoint: string;
  onChange: (index: number) => void;
  onDismiss?: () => void;
  children: ReactNode;
}> = ({ sheetRef, iosSnapPoint, onChange, onDismiss, children }) => {
  const insets = useSafeAreaInsets();
  const snapPoints = useMemo(
    () => (isAndroid ? ["100%"] : [iosSnapPoint]),
    [iosSnapPoint],
  );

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
      onDismiss={onDismiss}
      snapPoints={snapPoints}
      onChange={onChange}
      handleIndicatorStyle={{ backgroundColor: "white" }}
      backgroundStyle={{ backgroundColor: "#171717" }}
      backdropComponent={renderBackdrop}
      keyboardBehavior={isAndroid ? "fillParent" : "interactive"}
      keyboardBlurBehavior='restore'
      android_keyboardInputMode='adjustResize'
      topInset={isAndroid ? 0 : undefined}
    >
      <BottomSheetView
        style={{
          flex: 1,
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
          paddingBottom: Math.max(16, insets.bottom),
        }}
      >
        {children}
      </BottomSheetView>
    </SheetModal>
  );
};
