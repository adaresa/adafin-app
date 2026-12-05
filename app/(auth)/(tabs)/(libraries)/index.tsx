import { Platform } from "react-native";
import { TVLibraries } from "@/features/watch/TVLibraries";

const AdafinWatch = Platform.isTV
  ? null
  : require("@/features/watch/WatchScreen").WatchScreen;

export default function LibrariesPage() {
  if (Platform.isTV) {
    return <TVLibraries />;
  }

  return <AdafinWatch />;
}
