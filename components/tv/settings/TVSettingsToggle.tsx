import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { TVSettingsItem, type TVSettingsItemBaseProps } from "./TVSettingsItem";

export interface TVSettingsToggleProps extends TVSettingsItemBaseProps {
  value: boolean;
  onToggle: (value: boolean) => void;
}

export const TVSettingsToggle: React.FC<TVSettingsToggleProps> = ({
  value,
  onToggle,
  ...row
}) => (
  <TVSettingsItem onPress={() => onToggle(!value)} {...row}>
    {(focused) => (
      <View
        style={[
          styles.track,
          value ? styles.on : focused ? styles.offOnLight : styles.off,
        ]}
      >
        <View style={styles.thumb} />
      </View>
    )}
  </TVSettingsItem>
);

const styles = StyleSheet.create({
  track: {
    width: scaleSize(76),
    height: scaleSize(44),
    justifyContent: "center",
    alignItems: "flex-start",
    padding: scaleSize(4),
    borderRadius: radii.capsule,
  },
  on: { backgroundColor: tide.accent, alignItems: "flex-end" },
  off: { backgroundColor: withAlpha(tide.text, 0.2) },
  offOnLight: { backgroundColor: withAlpha(tide.bg, 0.35) },
  thumb: {
    width: scaleSize(36),
    height: scaleSize(36),
    borderRadius: radii.capsule,
    backgroundColor: tide.text,
  },
});
