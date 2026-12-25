import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { Platform, useWindowDimensions } from "react-native";

/**
 * A symbol at `size`, whatever the text size. Android draws the glyph as text
 * that grows with the font size until it is cut off, so there it is asked for
 * at size / fontScale, in a box that keeps `size`. In the middle of it: large
 * type grows by less than fontScale, so a large glyph is smaller than its box.
 */
export function SizedSymbol({
  size,
  style,
  name,
  ...props
}: SymbolViewProps & { size: number }) {
  const { fontScale } = useWindowDimensions();
  // The browser draws Android's symbols.
  const drawn =
    Platform.OS === "web" && typeof name === "object"
      ? { web: name.android }
      : name;
  const android = Platform.OS === "android" && fontScale > 0;
  return (
    <SymbolView
      {...props}
      name={drawn}
      size={android ? size / fontScale : size}
      resizeMode='scaleAspectFit'
      style={
        android
          ? [
              {
                width: size,
                height: size,
                alignItems: "center",
                justifyContent: "center",
              },
              style,
            ]
          : style
      }
    />
  );
}
