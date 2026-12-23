import { t } from "i18next";
import { useAtomValue } from "jotai";
import type React from "react";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { TVSettingsToggle } from "@/components/tv/settings";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPill } from "@/components/tv/TVPill";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { apiAtom } from "@/utils/atoms/api";
import { scaleSize } from "@/utils/scaleSize";
import { TVInput } from "./TVInput";
import { TVSignInPage } from "./TVSignInPage";
import { useQuickConnectOffered } from "./useQuickConnectOffered";

interface TVAddUserFormProps {
  serverName: string;
  serverAddress: string;
  onLogin: (
    username: string,
    password: string,
    saveAccount: boolean,
  ) => Promise<void>;
  onQuickConnect: (saveAccount: boolean) => Promise<void>;
  onBack: () => void;
  loading?: boolean;
  /** A panel is open over it. */
  disabled?: boolean;
}

export const TVAddUserForm: React.FC<TVAddUserFormProps> = ({
  serverName,
  serverAddress,
  onLogin,
  onQuickConnect,
  onBack,
  loading = false,
  disabled = false,
}) => {
  const codeOffered = useQuickConnectOffered(useAtomValue(apiAtom));
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [saveAccount, setSaveAccount] = useState(false);

  const logIn = async () => {
    if (loading || !username.trim()) return;
    await onLogin(username, password, saveAccount);
  };

  useTVBackPress(() => {
    if (loading || disabled) return false;
    onBack();
    return true;
  }, [loading, disabled, onBack]);

  return (
    <TVSignInPage
      high
      title={
        serverName
          ? `${t("login.login_to_title")} ${serverName}`
          : t("login.login_title")
      }
      message={serverAddress.replace(/^https?:\/\//, "")}
    >
      <TVInput
        placeholder={t("login.username_placeholder")}
        value={username}
        onChangeText={setUsername}
        autoCapitalize='none'
        autoCorrect={false}
        textContentType='username'
        returnKeyType='next'
        hasTVPreferredFocus
        disabled={disabled}
      />
      <TVInput
        placeholder={t("login.password_placeholder")}
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={() => void logIn()}
        secureTextEntry
        autoCapitalize='none'
        autoCorrect={false}
        textContentType='password'
        returnKeyType='done'
        disabled={disabled}
      />
      <TVSettingsToggle
        label={t("save_account.save_for_later")}
        value={saveAccount}
        onToggle={setSaveAccount}
        disabled={disabled}
      />
      <TVFocusRow style={styles.actions}>
        <TVPill
          look='primary'
          label={t("login.login_button")}
          busy={loading}
          focusable={!disabled}
          onPress={() => void logIn()}
        />
        {codeOffered ? (
          <TVPill
            label={t("login.login_with_code")}
            focusable={!disabled}
            onPress={() => {
              if (!loading) void onQuickConnect(saveAccount);
            }}
          />
        ) : null}
      </TVFocusRow>
    </TVSignInPage>
  );
};

const styles = StyleSheet.create({
  actions: {
    flexDirection: "row",
    justifyContent: "center",
    gap: scaleSize(20),
  },
});
