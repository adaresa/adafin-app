import axios from "axios";
import { t } from "i18next";
import { Alert } from "react-native";

// The server was reached and named by now, so this is never "Connection failed".
export const alertLoginFailed = (error: unknown) =>
  Alert.alert(
    t("login.sign_in_failed"),
    error instanceof Error
      ? error.message
      : t("login.an_unexpected_error_occurred"),
  );

// Jellyfin refuses to start Quick Connect with a 401 while it is turned off.
export const alertQuickConnectFailed = (error: unknown, server?: string) =>
  Alert.alert(
    t("login.error_title"),
    axios.isAxiosError(error) && error.response?.status === 401
      ? t("companion_login.error_quick_connect_disabled", { server })
      : t("login.failed_to_initiate_quick_connect"),
  );

export const alertServerUnreachable = () =>
  Alert.alert(
    t("login.connection_failed"),
    t("login.could_not_connect_to_server"),
  );

export const alertHttpNotTried = () =>
  Alert.alert(
    t("login.connection_failed"),
    t("login.https_answered_http_not_tried"),
  );

export const alertServerTooOld = () =>
  Alert.alert(
    t("login.too_old_server_text"),
    t("login.too_old_server_description"),
  );
