import { t } from "i18next";
import type React from "react";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import type {
  SavedServer,
  SavedServerAccount,
} from "@/utils/secureCredentials";
import { TVCircleButton, TVCircleRow } from "./TVCircleButton";
import { TVSignInPage } from "./TVSignInPage";
import { TVUserIcon } from "./TVUserIcon";

interface TVUserSelectionScreenProps {
  server: SavedServer;
  onUserSelect: (account: SavedServerAccount) => void;
  onAddUser: () => void;
  onChangeServer: () => void;
  disabled?: boolean;
}

export const TVUserSelectionScreen: React.FC<TVUserSelectionScreenProps> = ({
  server,
  onUserSelect,
  onAddUser,
  onChangeServer,
  disabled = false,
}) => {
  const accounts = server.accounts || [];

  useTVBackPress(() => {
    if (disabled) return false;
    onChangeServer();
    return true;
  }, [disabled, onChangeServer]);

  return (
    <TVSignInPage
      wide
      title={
        accounts.length > 0
          ? t("login.whos_watching")
          : t("login.add_user_to_login")
      }
      message={server.name || server.address.replace(/^https?:\/\//, "")}
    >
      <TVCircleRow>
        {accounts.map((account, index) => (
          <TVUserIcon
            key={account.userId}
            account={account}
            serverAddress={server.address}
            onPress={() => onUserSelect(account)}
            hasTVPreferredFocus={index === 0}
            disabled={disabled}
          />
        ))}
        <TVCircleButton
          icon='add'
          label={t("login.add_user")}
          onPress={onAddUser}
          hasTVPreferredFocus={accounts.length === 0}
          disabled={disabled}
        />
        <TVCircleButton
          icon='back'
          label={t("server.change_server")}
          onPress={onChangeServer}
          disabled={disabled}
        />
      </TVCircleRow>
    </TVSignInPage>
  );
};
