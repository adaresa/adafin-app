import { Ionicons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import { Neutral } from "./styles";

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 32,
    paddingVertical: 64,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
    marginTop: 16,
  },
  message: { color: Neutral.n400, textAlign: "center", marginTop: 8 },
  action: { marginTop: 24, minWidth: 160 },
});

export interface StateViewProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  busy?: boolean;
}

export const StateView: React.FC<StateViewProps> = ({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  busy,
}) => (
  <View style={styles.root}>
    <Ionicons name={icon} size={44} color={Neutral.n500} />
    <Text style={styles.title} accessibilityRole='header'>
      {title}
    </Text>
    {message ? <Text style={styles.message}>{message}</Text> : null}
    {actionLabel && onAction ? (
      <View style={styles.action}>
        <Button color='purple' onPress={onAction} loading={busy}>
          {actionLabel}
        </Button>
      </View>
    ) : null}
  </View>
);
