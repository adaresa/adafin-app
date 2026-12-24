import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert } from "react-native";
import { PasswordEntryModal } from "@/components/PasswordEntryModal";
import { PINEntryModal } from "@/components/PINEntryModal";
import { useJellyfin } from "@/providers/JellyfinProvider";
import type {
  SavedServer,
  SavedServerAccount,
} from "@/utils/secureCredentials";

interface Picked {
  server: SavedServer;
  account: SavedServerAccount;
}

interface SavedAccountHandlers {
  onQuickLogin?: (serverUrl: string, userId: string) => Promise<void>;
  onPasswordLogin?: (
    serverUrl: string,
    username: string,
    password: string,
  ) => Promise<void>;
  /** The saved sign-in no longer works: sign in to its server by hand. */
  onServerSelect: (server: SavedServer) => void;
  /** An account was forgotten. */
  onForgotten: () => void;
}

/**
 * Signing in to a saved account: at once, or after its PIN or password.
 * `prompts` holds the two sheets and must be rendered.
 */
export function useSavedAccountPrompts({
  onQuickLogin,
  onPasswordLogin,
  onServerSelect,
  onForgotten,
}: SavedAccountHandlers): {
  signIn: (server: SavedServer, account: SavedServerAccount) => Promise<void>;
  /** The account being signed in to now. */
  busy: Picked | null;
  prompts: ReactNode;
} {
  const { t } = useTranslation();
  const { removeSavedCredential } = useJellyfin();
  const [busy, setBusy] = useState<Picked | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [asking, setAsking] = useState<"pin" | "password" | null>(null);

  const quickLogin = async (choice: Picked) => {
    if (!onQuickLogin) return;
    setBusy(choice);
    try {
      await onQuickLogin(choice.server.address, choice.account.userId);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : t("server.session_expired");
      const expired = message.includes(t("server.session_expired"));
      Alert.alert(
        expired ? t("server.session_expired") : t("login.connection_failed"),
        expired ? t("server.please_login_again") : message,
        [
          {
            text: t("common.ok"),
            onPress: () => onServerSelect(choice.server),
          },
        ],
      );
    } finally {
      setBusy(null);
    }
  };

  const signIn = async (server: SavedServer, account: SavedServerAccount) => {
    if (busy) return;
    const choice = { server, account };
    if (account.securityType === "none") {
      await quickLogin(choice);
      return;
    }
    setPicked(choice);
    setAsking(account.securityType);
  };

  const stopAsking = () => {
    setAsking(null);
    setPicked(null);
  };

  const forgetPicked = async () => {
    if (!picked) return;
    await removeSavedCredential(picked.server.address, picked.account.userId);
    onForgotten();
    onServerSelect(picked.server);
    setPicked(null);
  };

  const prompts = (
    <>
      <PINEntryModal
        visible={asking === "pin"}
        onClose={stopAsking}
        onSuccess={async () => {
          const choice = picked;
          stopAsking();
          if (choice) await quickLogin(choice);
        }}
        onForgotPIN={forgetPicked}
        serverUrl={picked?.server.address ?? ""}
        userId={picked?.account.userId ?? ""}
        username={picked?.account.username ?? ""}
      />
      <PasswordEntryModal
        visible={asking === "password"}
        onClose={stopAsking}
        onSubmit={async (password) => {
          if (!picked || !onPasswordLogin) return;
          await onPasswordLogin(
            picked.server.address,
            picked.account.username,
            password,
          );
          stopAsking();
        }}
        username={picked?.account.username ?? ""}
      />
    </>
  );

  return { signIn, busy, prompts };
}
