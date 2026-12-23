import { useAtomValue } from "jotai";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import type { TideIconName } from "@/design/components/TideIcon";
import { TVPasswordEntry } from "@/features/sign-in/TVPasswordEntry";
import { TVPinEntry } from "@/features/sign-in/TVPinEntry";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { userAtom } from "@/utils/atoms/api";
import { tvUserSwitchModalAtom } from "@/utils/atoms/tvUserSwitchModal";
import type {
  AccountSecurityType,
  SavedServerAccount,
} from "@/utils/secureCredentials";

const ICONS: Record<AccountSecurityType, TideIconName> = {
  none: "person",
  pin: "keypad",
  password: "lock",
};

// Spec: hooks/useTVUserSwitchModal.test.tsx. It cannot sit next to this file,
// Expo Router turns everything under app/ into a route.
export default function TVUserSwitchModalPage() {
  const { t } = useTranslation();
  const modalState = useAtomValue(tvUserSwitchModalAtom);
  const userId = useAtomValue(userAtom)?.Id;
  /** The account whose PIN or password is asked for. */
  const [asking, setAsking] = useState<SavedServerAccount | null>(null);

  const stopAsking = useCallback(() => {
    if (!asking) return false;
    setAsking(null);
    return true;
  }, [asking]);
  const { submission, close } = useTVPanelRoute(
    tvUserSwitchModalAtom,
    stopAsking,
  );

  // Back can return to the list while a password login is still in flight.
  useEffect(() => {
    if (modalState && userId && userId !== modalState.currentUserId) close();
  }, [modalState, userId, close]);

  if (!modalState) return null;

  const { accounts, currentUserId, serverUrl, serverName } = modalState;
  const switchTo = (account: SavedServerAccount) => {
    if (!submission.start()) return;
    modalState.onAccountSelect(account);
    close();
  };

  if (asking) {
    const pin = asking.securityType === "pin";
    return (
      <TVSidePanel
        title={pin ? t("pin.enter_pin") : t("password.enter_password")}
        subtitle={asking.username}
      >
        {pin ? (
          <TVPinEntry
            serverUrl={serverUrl}
            userId={asking.userId}
            onSuccess={() => switchTo(asking)}
          />
        ) : (
          <TVPasswordEntry
            onSubmit={async (password) => {
              await modalState.onPasswordSubmit(asking.username, password);
              close();
            }}
          />
        )}
      </TVSidePanel>
    );
  }

  return (
    <TVSidePanel
      title={t("home.settings.switch_user.title")}
      subtitle={serverName}
    >
      <TVOptionList
        options={accounts.map((account) => ({
          label: account.username,
          value: account,
          icon: ICONS[account.securityType],
          selected: account.userId === currentUserId,
        }))}
        startAt={accounts.findIndex(({ userId: id }) => id !== currentUserId)}
        onPick={({ value }) => {
          if (value.userId === currentUserId) close();
          else if (value.securityType === "none") switchTo(value);
          else setAsking(value);
        }}
      />
    </TVSidePanel>
  );
}
