import { Platform } from "react-native";
import { TVLibraries } from "@/features/watch/TVLibraries";

// The phone's Watch root is in `features/watch/`; TV keeps the library list.
const AdafinWatch = Platform.isTV
  ? null
  : require("@/features/watch/WatchScreen").WatchScreen;

export default function LibrariesPage() {
  if (Platform.isTV) {
    return <TVLibraries />;
  }

  return <AdafinWatch />;
}
