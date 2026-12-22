import { BottomSheetScrollView, BottomSheetView } from "@gorhom/bottom-sheet";
import { type ComponentProps, createContext, useContext } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SHEET_PADDING, SHEET_PADDING_TOP } from "@/constants/Values";
import { sideInsetPadding } from "@/utils/sideInsetPadding";

/** Free space on either side of a sheet narrower than the window. */
export const SheetMarginContext = createContext(0);

/** Sheet content padding that keeps clear of the navigation bar. */
export const useSheetContentPadding = () => {
  const insets = useSafeAreaInsets();
  const margin = useContext(SheetMarginContext);
  // A sheet in the middle is already clear of that much of the side insets.
  const sides = { left: insets.left - margin, right: insets.right - margin };
  return {
    paddingTop: SHEET_PADDING_TOP,
    ...sideInsetPadding(sides, SHEET_PADDING),
    paddingBottom: insets.bottom + SHEET_PADDING,
  };
};

export const SheetView = ({
  style,
  ...props
}: ComponentProps<typeof BottomSheetView>) => {
  const padding = useSheetContentPadding();
  return <BottomSheetView style={[padding, style]} {...props} />;
};

export const SheetScrollView = ({
  contentContainerStyle,
  ...props
}: ComponentProps<typeof BottomSheetScrollView>) => {
  const padding = useSheetContentPadding();
  return (
    <BottomSheetScrollView
      contentContainerStyle={[padding, contentContainerStyle]}
      {...props}
    />
  );
};
