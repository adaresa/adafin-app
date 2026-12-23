import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useMiniBarsSpace } from "@/features/shell/miniBars";

// A pushed page: iOS's floating tab bar draws over it; on Android it already
// ends where the bar begins.
const TAB_BAR_CLEARANCE = Platform.OS === "ios" ? 76 : 0;
const END_SPACE = 24;

/** What a music page leaves free at its end: the tab bar, and the bars over it while something plays. */
export const useMusicBottomPadding = (): number => {
  const insets = useSafeAreaInsets();
  const miniBars = useMiniBarsSpace();
  return (
    END_SPACE +
    TAB_BAR_CLEARANCE +
    (Platform.OS === "ios" ? insets.bottom : 0) +
    miniBars
  );
};
