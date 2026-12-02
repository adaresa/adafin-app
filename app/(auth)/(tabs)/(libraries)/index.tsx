import { Platform } from "react-native";
import { TVLibraries } from "@/components/library/TVLibraries";

// The phone's Watch root is in `adafin/watch/`; TV keeps the library list.
const AdafinWatch = Platform.isTV
  ? null
  : require("@/adafin/watch/WatchScreen").WatchScreen;

export default function LibrariesPage() {
  if (Platform.isTV) {
    return <TVLibraries />;
  }

  return <AdafinWatch />;
}
