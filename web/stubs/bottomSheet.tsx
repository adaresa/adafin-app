import {
  type ReactNode,
  type Ref,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  FlatList,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type ViewStyle,
} from "react-native";
import { Dialog } from "@/components/menu/web/Dialog";

interface SheetHandle {
  present: () => void;
  dismiss: () => void;
  close: () => void;
  forceClose: () => void;
  expand: () => void;
  collapse: () => void;
  snapToIndex: (index: number) => void;
}

interface SheetProps {
  ref?: Ref<SheetHandle>;
  children?: ReactNode;
  onChange?: (index: number) => void;
  onDismiss?: () => void;
  enablePanDownToClose?: boolean;
  enableDynamicSizing?: boolean;
  snapPoints?: (string | number)[];
  backgroundStyle?: ViewStyle;
}

/**
 * gorhom's sheet in a browser: a dialog in the middle of the window, for every
 * sheet of the app. It has the one height, its content's or its tallest snap
 * point, and what is about dragging it does nothing.
 */
export function BottomSheetModal({
  ref,
  children,
  onChange,
  onDismiss,
  enablePanDownToClose = true,
  enableDynamicSizing = true,
  snapPoints,
  backgroundStyle,
}: SheetProps) {
  const [open, setOpen] = useState(false);
  // `onChange` often dismisses once more; it is told of one closing once.
  const isOpen = useRef(false);

  const present = () => {
    if (isOpen.current) return;
    isOpen.current = true;
    setOpen(true);
    // Once it is on screen, as after gorhom's way up.
    requestAnimationFrame(() => {
      if (isOpen.current) onChange?.(0);
    });
  };
  const dismiss = () => {
    if (!isOpen.current) return;
    isOpen.current = false;
    setOpen(false);
    onChange?.(-1);
    onDismiss?.();
  };
  // One handle for good: some keep it in an effect's dependencies.
  const latest = useRef({ present, dismiss });
  latest.current = { present, dismiss };
  const show = useCallback(() => latest.current.present(), []);
  const hide = useCallback(() => latest.current.dismiss(), []);
  useImperativeHandle(
    ref,
    () => ({
      present: show,
      expand: show,
      snapToIndex: (index) => (index < 0 ? hide() : show()),
      collapse: () => undefined,
      dismiss: hide,
      close: hide,
      forceClose: hide,
    }),
    [show, hide],
  );

  if (!open) return null;
  const height = enableDynamicSizing ? undefined : snapPoints?.at(-1);
  return (
    <Dialog onClose={enablePanDownToClose ? hide : undefined}>
      <View
        style={[
          styles.sheet,
          { backgroundColor: backgroundStyle?.backgroundColor },
          height === undefined
            ? undefined
            : {
                // "80%" of the window.
                height: (typeof height === "string"
                  ? `${Number.parseFloat(height)}vh`
                  : height) as number,
              },
        ]}
      >
        {children}
      </View>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  // Shrinks to the dialog's greatest height, so that a list inside scrolls.
  sheet: { flexShrink: 1, minHeight: 0, paddingVertical: 14 },
});

export const BottomSheetModalProvider = ({
  children,
}: {
  children?: ReactNode;
}) => <>{children}</>;
export const BottomSheetBackdrop = () => null;
export const BottomSheetView = View;
export const BottomSheetScrollView = ScrollView;
export const BottomSheetFlatList = FlatList;
export const BottomSheetTextInput = TextInput;
export default BottomSheetModal;
