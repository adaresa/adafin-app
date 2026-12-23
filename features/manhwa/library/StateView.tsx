import { Ionicons } from "@expo/vector-icons";
import { useNetInfo } from "@react-native-community/netinfo";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import {
  type ManhwaAccess,
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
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

interface Props {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
  busy?: boolean;
}

export const StateView: React.FC<Props> = ({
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

export const AccessStateView: React.FC<{
  access: ManhwaAccess;
  onRetry: () => void;
  busy?: boolean;
}> = ({ access, onRetry, busy }) => {
  const { t } = useTranslation();
  switch (access.state) {
    case "unlinked":
      return (
        <StateView
          icon='person-circle-outline'
          title={t("adafin.manhwa.unlinked_title")}
          message={t("adafin.manhwa.unlinked_message")}
          actionLabel={t("adafin.manhwa.check_again")}
          onAction={onRetry}
          busy={busy}
        />
      );
    case "not_enabled":
    case "denied":
      return (
        <StateView
          icon='lock-closed-outline'
          title={t("adafin.manhwa.not_enabled_title")}
          message={t("adafin.manhwa.not_enabled_message")}
        />
      );
    case "unavailable":
      return <UnavailableView onRetry={onRetry} busy={busy} />;
    default:
      return null;
  }
};

const UnavailableView: React.FC<{
  onRetry: () => void;
  busy?: boolean;
}> = ({ onRetry, busy }) => {
  const { t } = useTranslation();
  // Without a connection it is not the server that fails to answer.
  const disconnected = useNetInfo().isConnected === false;
  return (
    <StateView
      icon='cloud-offline-outline'
      title={t(
        disconnected
          ? "adafin.home.offline_title"
          : "adafin.manhwa.unavailable_title",
      )}
      message={t(
        disconnected
          ? "adafin.downloads.offline_none_message"
          : "adafin.manhwa.unavailable_message",
      )}
      actionLabel={t("adafin.manhwa.retry")}
      onAction={onRetry}
      busy={busy}
    />
  );
};

/** A request failure, explained in plain words with a retry. */
export const RequestErrorView: React.FC<{
  error: unknown;
  onRetry: () => void;
  busy?: boolean;
}> = ({ error, onRetry, busy }) => {
  const { t } = useTranslation();
  if (error instanceof ManhwaAccessError) {
    return <AccessStateView access={error.access} onRetry={onRetry} />;
  }
  if (error instanceof ManhwaUnavailableError) {
    return <UnavailableView onRetry={onRetry} busy={busy} />;
  }
  if (error instanceof ManhwaHttpError && error.status === 403) {
    return (
      <StateView
        icon='lock-closed-outline'
        title={t("adafin.manhwa.no_title_access")}
      />
    );
  }
  if (error instanceof ManhwaHttpError && error.status === 404) {
    return (
      <StateView
        icon='help-circle-outline'
        title={t("adafin.manhwa.title_gone")}
      />
    );
  }
  return (
    <StateView
      icon='alert-circle-outline'
      title={t("adafin.manhwa.load_failed")}
      actionLabel={t("adafin.manhwa.retry")}
      onAction={onRetry}
      busy={busy}
    />
  );
};
