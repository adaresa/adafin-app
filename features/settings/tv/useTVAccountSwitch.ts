import { useIsFocused } from "expo-router";
import { useAtom, useAtomValue } from "jotai";
import { useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, type ViewInstance } from "react-native";
import { useTVUserSwitchModal } from "@/hooks/useTVUserSwitchModal";
import { apiAtom, useJellyfin, userAtom } from "@/providers/JellyfinProvider";
import { tvUserSwitchModalAtom } from "@/utils/atoms/tvUserSwitchModal";
import { requestTVFocus } from "@/utils/requestTVFocus";
import {
  getPreviousServers,
  type SavedServerAccount,
} from "@/utils/secureCredentials";

export function useTVAccountSwitch() {
  const { t } = useTranslation();
  const { loginWithSavedCredential, loginWithPassword } = useJellyfin();
  const [user] = useAtom(userAtom);
  const [api] = useAtom(apiAtom);
  const { showUserSwitchModal } = useTVUserSwitchModal();

  const switchOpen = useAtomValue(tvUserSwitchModalAtom) !== null;
  const isFocused = useIsFocused();
  const switchUserRowRef = useRef<ViewInstance>(null);
  const switchWasOpen = useRef(false);
  useEffect(() => {
    if (switchOpen) {
      switchWasOpen.current = true;
      return;
    }
    // The atom clears before the route pops: wait for the page, and for its
    // focus guide to be on again, before handing the focus back to the row.
    if (!switchWasOpen.current || !isFocused) return;
    const frame = requestAnimationFrame(() => {
      switchWasOpen.current = false;
      requestTVFocus(switchUserRowRef.current);
    });
    return () => cancelAnimationFrame(frame);
  }, [switchOpen, isFocused]);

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

  const handleAccountSelect = async (account: SavedServerAccount) => {
    if (!currentServer) return;
    try {
      await loginWithSavedCredential(currentServer.address, account.userId);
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

  const handleSwitchUser = () => {
    if (!currentServer || !user?.Id) return;
    showUserSwitchModal(currentServer, user.Id, {
      onAccountSelect: handleAccountSelect,
      // A sign-in once submitted completes, also when the user backs out of the wait.
      onPasswordSubmit: (username, password) =>
        loginWithPassword(currentServer.address, username, password),
    });
  };

  return { switchUserRowRef, hasOtherAccounts, switchOpen, handleSwitchUser };
}
