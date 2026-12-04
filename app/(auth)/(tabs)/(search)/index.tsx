import { Platform } from "react-native";
import { TVSearchScreen } from "@/features/search/TVSearchScreen";

// The phone's Search and the TV's are separate screens in `features/search/`.
const AdafinSearch = Platform.isTV
  ? null
  : require("@/features/search/SearchScreen").SearchScreen;

export default function SearchRoute() {
  return AdafinSearch ? <AdafinSearch /> : <TVSearchScreen />;
}
