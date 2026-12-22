import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import type { ServerUrlResolverState } from "@/hooks/useServerUrlResolver";

// For layouts (ListItem rows) that don't fit the full `ServerUrlField`. Renders nothing while idle.
export function ServerUrlStatusText({
  state,
  style,
}: {
  state: ServerUrlResolverState;
  /** NativeWind turns a `className` on this component into `style` before it gets here: read `style`. */
  style?: StyleProp<ViewStyle & TextStyle>;
  className?: string;
}) {
  const { t } = useTranslation();

  if (state.status === "idle") return null;

  if (state.status === "resolving") {
    return (
      <View style={[styles.line, style]}>
        <ActivityIndicator size='small' color={tide.text2} />
        <TideText variant='secondary' color='text2'>
          {t("server_url.resolving")}
        </TideText>
      </View>
    );
  }

  if (state.status === "ok") {
    return (
      <TideText variant='secondary' color='positive' style={style}>
        {t("server_url.resolved", { url: state.resolvedUrl })}
      </TideText>
    );
  }

  const message =
    state.reason === "wrong-service"
      ? t("server_url.wrong_service")
      : state.reason === "invalid" || state.reason === "empty"
        ? t("server_url.invalid_url")
        : t("server_url.unreachable");

  return (
    <TideText
      variant='secondary'
      color='danger'
      style={style}
      accessibilityLiveRegion='polite'
    >
      {message}
    </TideText>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", alignItems: "center", gap: 8 },
});
