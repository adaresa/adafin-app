import { LinearGradient } from "expo-linear-gradient";
import { StyleSheet } from "react-native";

// Keeps a transparent header's title readable over scrolling content.
export const HeaderGradient = () => (
  <LinearGradient
    colors={["rgba(0,0,0,1)", "rgba(0,0,0,0.8)", "rgba(0,0,0,0)"]}
    locations={[0, 0.7, 1]}
    style={StyleSheet.absoluteFill}
    pointerEvents='none'
  />
);
