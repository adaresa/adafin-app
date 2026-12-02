import { StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { radii, sizes } from "../space";
import { GlassPanel } from "./GlassPanel";
import { PressableScale } from "./PressableScale";
import { TideIcon, type TideIconName } from "./TideIcon";

export interface GlassIconButtonProps {
  icon: TideIconName;
  accessibilityLabel: string;
  onPress?: () => void;
  /** The drawn circle; 44 by default, never smaller than the touch target. */
  size?: number;
}

/**
 * A round glass button for chrome that floats over artwork: the hero's add
 * and download, the avatar over a hero (mockup B `.gbtn.glass`).
 */
export function GlassIconButton({
  icon,
  accessibilityLabel,
  onPress,
  size = sizes.minTarget,
}: GlassIconButtonProps) {
  const side = Math.max(size, sizes.minTarget);
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole='button'
      accessibilityLabel={accessibilityLabel}
      style={{ width: side, height: side }}
    >
      <GlassPanel radius={radii.capsule} style={StyleSheet.absoluteFill}>
        <View style={styles.center}>
          <TideIcon
            name={icon}
            size={Math.round(side * 0.45)}
            color={tide.text}
          />
        </View>
      </GlassPanel>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
});
