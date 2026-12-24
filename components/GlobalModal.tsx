import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { useCallback, useEffect } from "react";
import { useWindowDimensions } from "react-native";
import { SheetMarginContext } from "@/components/common/SheetContent";
import {
  SHEET_HANDLE_WIDTH,
  SHEET_MAX_HEIGHT_RATIO,
  SHEET_MAX_WIDTH,
  SHEET_RADIUS,
} from "@/constants/Values";
import { tide } from "@/design/colors";
import {
  useGlobalModal,
  useGlobalModalSheet,
} from "@/providers/GlobalModalProvider";

// Mounted at the root, after BottomSheetModalProvider; driven by useGlobalModal.
export const GlobalModal = () => {
  const { hideModal } = useGlobalModal();
  const { onModalClosed, modalState, modalRef, isVisible } =
    useGlobalModalSheet();
  // Derived here rather than passed in by callers: this component re-renders on
  // rotation, so a sheet that is already open follows the new window size.
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const maxDynamicContentSize = windowHeight * SHEET_MAX_HEIGHT_RATIO;
  const margin = Math.max(0, (windowWidth - SHEET_MAX_WIDTH) / 2);

  useEffect(() => {
    if (isVisible && modalState.content) {
      modalRef.current?.present();
    }
  }, [isVisible, modalState.content, modalRef]);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index === -1) {
        hideModal();
      }
    },
    [hideModal],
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

  const defaultOptions = {
    enableDynamicSizing: true,
    enablePanDownToClose: true,
    enableContentPanningGesture: true,
    backgroundStyle: {
      backgroundColor: tide.sheet,
      borderRadius: SHEET_RADIUS,
    },
    handleIndicatorStyle: {
      backgroundColor: tide.trackOnImage,
      width: SHEET_HANDLE_WIDTH,
    },
  };

  const modalOptions = { ...defaultOptions, ...modalState.options };

  return (
    <BottomSheetModal
      // VoiceOver reads the sheet as one element otherwise, its rows out of reach.
      accessible={false}
      ref={modalRef}
      enableDynamicSizing={modalOptions.enableDynamicSizing}
      maxDynamicContentSize={maxDynamicContentSize}
      onChange={handleSheetChanges}
      onDismiss={onModalClosed}
      backdropComponent={renderBackdrop}
      handleIndicatorStyle={modalOptions.handleIndicatorStyle}
      backgroundStyle={modalOptions.backgroundStyle}
      enablePanDownToClose={modalOptions.enablePanDownToClose}
      enableContentPanningGesture={modalOptions.enableContentPanningGesture}
      enableDismissOnClose
      // gorhom's defaults on purpose: the app draws edge to edge, so the window never resizes for the
      // keyboard and `adjustResize` pushed the sheet behind it. Sheets with inputs scroll their content.
      keyboardBlurBehavior='restore'
      stackBehavior='push'
      style={{ zIndex: 1000, marginHorizontal: margin }}
    >
      <SheetMarginContext value={margin}>
        {modalState.content}
      </SheetMarginContext>
    </BottomSheetModal>
  );
};
