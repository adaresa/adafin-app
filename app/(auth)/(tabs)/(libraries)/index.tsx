import { Platform } from "react-native";
import { TVLibraries } from "@/components/library/TVLibraries";

// Adafin: the phone's Watch root is ours (M10, `adafin/watch/`); TV keeps
// upstream's library list.
const AdafinWatch = Platform.isTV
  ? null
  : require("@/adafin/watch/WatchScreen").WatchScreen;

export default function LibrariesPage() {
  if (Platform.isTV) {
    return <TVLibraries />;
  }

  return <AdafinWatch />;
}
