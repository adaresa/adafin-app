import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  type StyleProp,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import type { ServerUrlResolverState } from "@/hooks/useServerUrlResolver";
import { Text } from "./Text";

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
      <View style={style} className='flex-row items-center'>
        <ActivityIndicator size='small' color='#9ca3af' />
        <Text className='text-xs text-neutral-400 ml-2'>
          {t("server_url.resolving")}
        </Text>
      </View>
    );
  }

  if (state.status === "ok") {
    return (
      <Text style={style} className='text-xs text-green-500'>
        {t("server_url.resolved", { url: state.resolvedUrl })}
      </Text>
    );
  }

  const message =
    state.reason === "wrong-service"
      ? t("server_url.wrong_service")
      : state.reason === "invalid" || state.reason === "empty"
        ? t("server_url.invalid_url")
        : t("server_url.unreachable");

  return (
    <Text style={style} className='text-xs text-red-500'>
      {message}
    </Text>
  );
}
