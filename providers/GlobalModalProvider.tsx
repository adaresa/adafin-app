import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import React, {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { BackHandler, Platform } from "react-native";

interface ModalOptions {
  enableDynamicSizing?: boolean;
  enablePanDownToClose?: boolean;
  /** Off for content with drags of its own: the sheet then moves by its handle only. */
  enableContentPanningGesture?: boolean;
  backgroundStyle?: object;
  handleIndicatorStyle?: object;
}

interface GlobalModalState {
  content: ReactNode | null;
  options?: ModalOptions;
}

/** What opens and closes the sheet. Never changes, so its callers don't draw again as sheets come and go. */
interface GlobalModalContextType {
  showModal: (content: ReactNode, options?: ModalOptions) => void;
  hideModal: () => void;
  /**
   * Runs once the sheet has left the screen, at once with none up. For a menu
   * entry that shows another sheet: on Android the menu is this sheet too, and
   * content shown while it still slides away is closed along with it.
   */
  afterModalClosed: (run: () => void) => void;
}

/** The sheet itself. */
interface GlobalModalSheetContextType {
  /** `GlobalModal`'s, when its sheet is gone. */
  onModalClosed: () => void;
  isVisible: boolean;
  modalState: GlobalModalState;
  modalRef: React.RefObject<BottomSheetModal | null>;
}

const GlobalModalContext = createContext<GlobalModalContextType | undefined>(
  undefined,
);

export const useGlobalModal = () => {
  const context = useContext(GlobalModalContext);
  if (!context) {
    throw new Error("useGlobalModal must be used within GlobalModalProvider");
  }
  return context;
};

const GlobalModalSheetContext = createContext<
  GlobalModalSheetContextType | undefined
>(undefined);

export const useGlobalModalSheet = () => {
  const context = useContext(GlobalModalSheetContext);
  if (!context) {
    throw new Error(
      "useGlobalModalSheet must be used within GlobalModalProvider",
    );
  }
  return context;
};

interface GlobalModalProviderProps {
  children: ReactNode;
}

export const GlobalModalProvider: React.FC<GlobalModalProviderProps> = ({
  children,
}) => {
  const [modalState, setModalState] = useState<GlobalModalState>({
    content: null,
    options: undefined,
  });
  const [isVisible, setIsVisible] = useState(false);
  const modalRef = useRef<BottomSheetModal>(null);
  const onScreen = useRef(false);
  const waiting = useRef<(() => void)[]>([]);
  // Which showModal the content on screen came from.
  const shown = useRef(0);

  const showModal = useCallback(
    (content: ReactNode, options?: ModalOptions) => {
      shown.current += 1;
      onScreen.current = true;
      setModalState({ content, options });
      setIsVisible(true);
    },
    [],
  );

  const hideModal = useCallback(() => {
    const hidden = shown.current;
    // Before dismiss: on a sheet already down it reports the close at once,
    // and what waited for that shows the next content.
    setIsVisible(false);
    modalRef.current?.dismiss();
    // After the dismiss animation.
    requestAnimationFrame(() => {
      if (shown.current !== hidden) return;
      setModalState({ content: null, options: undefined });
    });
  }, []);

  const afterModalClosed = useCallback((run: () => void) => {
    if (onScreen.current) waiting.current.push(run);
    else run();
  }, []);

  const onModalClosed = useCallback(() => {
    onScreen.current = false;
    for (const run of waiting.current.splice(0)) run();
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const onBackPress = () => {
      if (isVisible) {
        hideModal();
        return true;
      }
      return false;
    };

    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      onBackPress,
    );

    return () => subscription.remove();
  }, [isVisible, hideModal]);

  const value = useMemo(
    () => ({ showModal, hideModal, afterModalClosed }),
    [showModal, hideModal, afterModalClosed],
  );
  const sheet = useMemo(
    () => ({ onModalClosed, isVisible, modalState, modalRef }),
    [onModalClosed, isVisible, modalState],
  );

  return (
    <GlobalModalContext.Provider value={value}>
      <GlobalModalSheetContext.Provider value={sheet}>
        {children}
      </GlobalModalSheetContext.Provider>
    </GlobalModalContext.Provider>
  );
};

export type { GlobalModalContextType, ModalOptions };
