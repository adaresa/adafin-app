import { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  type ComponentProps,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { BackHandler, Platform } from "react-native";

type Props = Omit<ComponentProps<typeof BottomSheetModal>, "ref"> & {
  ref?: Ref<BottomSheetModal>;
};

/** gorhom's modal, which Android's back closes before it leaves the page. */
export function SheetModal({ ref, onAnimate, onDismiss, ...props }: Props) {
  const modal = useRef<BottomSheetModal | null>(null);
  // gorhom hands out a new handle as it renders, so both always get the latest.
  const attach = useCallback(
    (handle: BottomSheetModal | null) => {
      modal.current = handle;
      if (typeof ref === "function") ref(handle);
      else if (ref) ref.current = handle;
    },
    [ref],
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (Platform.OS !== "android" || !open) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        modal.current?.dismiss();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open]);

  return (
    <BottomSheetModal
      // gorhom makes the whole sheet one element by default, and VoiceOver then
      // can't reach anything in it.
      accessible={false}
      {...props}
      ref={attach}
      // From the start of its way in to the start of its way out: a back while
      // it leaves is meant for the page.
      onAnimate={(fromIndex, toIndex, ...positions) => {
        setOpen(toIndex >= 0);
        onAnimate?.(fromIndex, toIndex, ...positions);
      }}
      onDismiss={(...args) => {
        setOpen(false);
        onDismiss?.(...args);
      }}
    />
  );
}
