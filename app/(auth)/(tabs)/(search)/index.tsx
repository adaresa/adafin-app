import { Platform } from "react-native";
import { TVSearchScreen } from "@/features/search/TVSearchScreen";

const AdafinSearch = Platform.isTV
  ? null
  : require("@/features/search/SearchScreen").SearchScreen;

export default function SearchRoute() {
  return AdafinSearch ? <AdafinSearch /> : <TVSearchScreen />;
}
