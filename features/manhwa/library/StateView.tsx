import { useNetInfo } from "@react-native-community/netinfo";
import { useTranslation } from "react-i18next";
import {
  type ManhwaAccess,
  ManhwaAccessError,
  ManhwaHttpError,
  ManhwaUnavailableError,
} from "@/features/manhwa/session/transport";
import { StateView } from "./StateMessage";

export { StateView };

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
