import { StyleSheet } from "react-native";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "../TVText";

/** Over a group of settings. */
export const TVSectionHeader: React.FC<{ title: string }> = ({ title }) => (
  <TVText variant='heading' numberOfLines={1} style={styles.title}>
    {title}
  </TVText>
);

/** Says more about the setting above it. */
export const TVSettingsNote: React.FC<{ children: string }> = ({
  children,
}) => (
  <TVText variant='caption' color='text2' style={styles.note}>
    {children}
  </TVText>
);

const styles = StyleSheet.create({
  title: {
    marginTop: scaleSize(36),
    marginBottom: scaleSize(12),
    marginLeft: scaleSize(28),
  },
  note: {
    marginTop: scaleSize(4),
    marginBottom: scaleSize(16),
    marginHorizontal: scaleSize(28),
  },
});
