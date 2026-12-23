import { t } from "i18next";
import type React from "react";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { TVCustomHeaderEditor } from "@/components/tv/settings";
import { TVFocusRow } from "@/components/tv/TVFocusRow";
import { TVPill } from "@/components/tv/TVPill";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { type CustomHeader, usableCustomHeaders } from "@/utils/customHeaders";
import { scaleSize } from "@/utils/scaleSize";
import { TVInput } from "./TVInput";
import { TVSignInPage } from "./TVSignInPage";

interface TVAddServerFormProps {
  onConnect: (url: string, headers?: CustomHeader[]) => Promise<void>;
  onBack: () => void;
  loading?: boolean;
}

export const TVAddServerForm: React.FC<TVAddServerFormProps> = ({
  onConnect,
  onBack,
  loading = false,
}) => {
  const [serverURL, setServerURL] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [pendingHeaders, setPendingHeaders] = useState<CustomHeader[]>([]);

  const connect = async () => {
    if (loading || !serverURL.trim()) return;
    const headers = usableCustomHeaders(pendingHeaders);
    // `undefined` keeps the server's saved headers instead of clearing them.
    await onConnect(serverURL.trim(), headers.length > 0 ? headers : undefined);
  };

  useTVBackPress(() => {
    if (loading) return false;
    onBack();
    return true;
  }, [loading, onBack]);

  return (
    <TVSignInPage high title={t("server.enter_url_to_jellyfin_server")}>
      <TVInput
        placeholder={t("server.server_url_placeholder")}
        value={serverURL}
        onChangeText={setServerURL}
        onSubmitEditing={() => void connect()}
        keyboardType='url'
        autoCapitalize='none'
        autoCorrect={false}
        textContentType='URL'
        returnKeyType='done'
        hasTVPreferredFocus
      />
      <TVFocusRow style={styles.actions}>
        <TVPill
          look='primary'
          label={t("server.connect_button")}
          busy={loading}
          onPress={() => void connect()}
        />
        <TVPill
          look='bare'
          label={t("custom_headers.title")}
          onPress={() => setShowAdvanced(!showAdvanced)}
        />
      </TVFocusRow>
      {showAdvanced ? (
        <TVCustomHeaderEditor
          serviceLabel={t("custom_headers.title")}
          headers={pendingHeaders}
          onHeadersChange={setPendingHeaders}
          disabled={loading}
        />
      ) : null}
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
