import { View } from "react-native";
import { useMiniBarsSpace } from "./miniBars";

/** Room for the bars over the tab bar at the end of a page, while one is up. */
export function MiniBarSpace() {
  const height = useMiniBarsSpace();
  return height ? <View style={{ height }} /> : null;
}
