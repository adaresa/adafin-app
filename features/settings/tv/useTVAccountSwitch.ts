import { useAtom } from "jotai";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, type ViewInstance } from "react-native";
import { useTVUserSwitchModal } from "@/hooks/useTVUserSwitchModal";
import { apiAtom, useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import { requestTVFocus } from "@/utils/requestTVFocus";
import {
  getPreviousServers,
  type SavedServer,
  type SavedServerAccount,
} from "@/utils/secureCredentials";

/** Switching to another saved account of the current server, with its PIN or password prompt. */
export function useTVAccountSwitch() {
  const { t } = useTranslation();
  const { loginWithSavedCredential, loginWithPassword } = useJellyfin();
  const [user] = useAtom(userAtom);
  const [api] = useAtom(apiAtom);
  const { showUserSwitchModal } = useTVUserSwitchModal();

  const [pinModalVisible, setPinModalVisible] = useState(false);
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [selectedServer, setSelectedServer] = useState<SavedServer | null>(
    null,
  );
  const [selectedAccount, setSelectedAccount] =
    useState<SavedServerAccount | null>(null);

  const isAnyModalOpen = pinModalVisible || passwordModalVisible;

  // The PIN and password prompts are overlays in this page: closed, they
  // leave the focus nowhere. Hand it back to the row that opened them. The
  // row used hasTVPreferredFocus for this, which a tab root must not set.
  const switchUserRowRef = useRef<ViewInstance>(null);
  const promptWasOpen = useRef(false);
  useEffect(() => {
    if (promptWasOpen.current && !isAnyModalOpen) {
      requestTVFocus(switchUserRowRef.current);
    }
    promptWasOpen.current = isAnyModalOpen;
  }, [isAnyModalOpen]);

  const currentServer = useMemo(() => {
    if (!api?.basePath) return null;
    const servers = getPreviousServers();
    return servers.find((s) => s.address === api.basePath) || null;
  }, [api?.basePath]);

  const otherAccounts = useMemo(() => {
    if (!currentServer || !user?.Id) return [];
    return currentServer.accounts.filter(
      (account) => account.userId !== user.Id,
    );
  }, [currentServer, user?.Id]);

  const hasOtherAccounts = otherAccounts.length > 0;

  const loginSaved = async (serverUrl: string, userId: string) => {
    try {
      await loginWithSavedCredential(serverUrl, userId);
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : t("server.session_expired");
      const isSessionExpired = errorMessage.includes(
        t("server.session_expired"),
      );
      Alert.alert(
        isSessionExpired
          ? t("server.session_expired")
          : t("login.connection_failed"),
        isSessionExpired ? t("server.please_login_again") : errorMessage,
      );
    }
  };

  const handleAccountSelect = async (account: SavedServerAccount) => {
    if (!currentServer) return;

    if (account.securityType === "none") {
      await loginSaved(currentServer.address, account.userId);
    } else if (account.securityType === "pin") {
      setSelectedServer(currentServer);
      setSelectedAccount(account);
      setPinModalVisible(true);
    } else if (account.securityType === "password") {
      setSelectedServer(currentServer);
      setSelectedAccount(account);
      setPasswordModalVisible(true);
    }
  };

  const handlePinSuccess = async () => {
    setPinModalVisible(false);
    if (selectedServer && selectedAccount) {
      await loginSaved(selectedServer.address, selectedAccount.userId);
    }
    setSelectedServer(null);
    setSelectedAccount(null);
  };

  const handlePasswordSubmit = async (password: string) => {
    if (selectedServer && selectedAccount) {
      await loginWithPassword(
        selectedServer.address,
        selectedAccount.username,
        password,
      );
    }
    setPasswordModalVisible(false);
    setSelectedServer(null);
    setSelectedAccount(null);
  };

  const handleSwitchUser = () => {
    if (!currentServer || !user?.Id) return;
    showUserSwitchModal(currentServer, user.Id, {
      onAccountSelect: handleAccountSelect,
    });
  };

  const closePinPrompt = () => {
    setPinModalVisible(false);
    setSelectedAccount(null);
    setSelectedServer(null);
  };

  const closePasswordPrompt = () => {
    setPasswordModalVisible(false);
    setSelectedAccount(null);
    setSelectedServer(null);
  };

  return {
    switchUserRowRef,
    hasOtherAccounts,
    isAnyModalOpen,
    handleSwitchUser,
    pinModalVisible,
    passwordModalVisible,
    selectedServer,
    selectedAccount,
    handlePinSuccess,
    handlePasswordSubmit,
    closePinPrompt,
    closePasswordPrompt,
  };
}

export type TVAccountSwitch = ReturnType<typeof useTVAccountSwitch>;
