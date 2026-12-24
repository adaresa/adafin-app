import axios from "axios";
import type { TFunction } from "i18next";
import { markExpectedError } from "@/utils/errors";
import { OWN_SERVER } from "@/utils/jellyfin/ownServer";
import { writeErrorLog, writeToLog } from "@/utils/log";

// The alert shows only a translated message; the log says whether it was DNS,
// TLS, a timeout or an HTTP status.
export const describeRequestError = (error: unknown): string => {
  if (axios.isAxiosError(error)) {
    return [
      error.code,
      error.response ? `HTTP ${error.response.status}` : "no response",
      error.message,
    ]
      .filter(Boolean)
      .join(", ");
  }
  return error instanceof Error
    ? `${error.name}: ${error.message}`
    : String(error);
};

/** Wrong credentials and unreachable servers are the user's input, not app defects: WARN. */
export const logLoginFailure = (label: string, error: unknown): void => {
  writeToLog(
    axios.isAxiosError(error) &&
      (!error.response || error.response.status === 401)
      ? "WARN"
      : "ERROR",
    `${label}: ${describeRequestError(error)}`,
  );
};

/** Only someone who typed the address can be asked to check it. */
export const unreachableMessage = (t: TFunction): string =>
  OWN_SERVER
    ? t("login.own_server_unreachable")
    : t("login.could_not_connect_to_server");

/** The login form's message for an HTTP failure, marked expected; undefined for anything else. */
export const loginErrorFor = (
  error: unknown,
  t: TFunction,
): Error | undefined => {
  if (!axios.isAxiosError(error)) return undefined;
  if (!error.response) {
    return markExpectedError(new Error(unreachableMessage(t)));
  }
  switch (error.response.status) {
    case 401:
      return markExpectedError(
        new Error(t("login.invalid_username_or_password")),
      );
    case 403:
      return markExpectedError(
        new Error(t("login.user_does_not_have_permission_to_log_in")),
      );
    case 408:
      return markExpectedError(
        new Error(
          t("login.server_is_taking_too_long_to_respond_try_again_later"),
        ),
      );
    case 429:
      return markExpectedError(
        new Error(t("login.server_received_too_many_requests_try_again_later")),
      );
    case 500:
      return markExpectedError(new Error(t("login.there_is_a_server_error")));
    default:
      return markExpectedError(
        new Error(
          t("login.an_unexpected_error_occurred_did_you_enter_the_correct_url"),
        ),
      );
  }
};

export const logSeerrClearFailure = (e: unknown): void => {
  writeErrorLog(
    `Failed to clear Seerr data: ${e instanceof Error ? e.message : e}`,
  );
};
