import { t } from "i18next";
import type React from "react";
import { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { QUICK_CONNECT_CODE_LIFETIME_MS } from "@/constants/QuickConnect";
import { tide } from "@/design/colors";
import type { QuickConnectStatus } from "@/hooks/useQuickConnect";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { quickConnectPairingUrl } from "@/utils/quickConnectPairing";
import { scaleSize } from "@/utils/scaleSize";
import { TVSignInPage } from "./TVSignInPage";

const QR_SIZE = scaleSize(360);

interface TVQRCodeDisplayProps {
  serverUrl: string;
  code: string;
  /** The server's id, for the phone to tell a TV on another server apart. */
  serverId?: string;
  /** The server's id is still being read; the QR code would change under it. */
  qrPending?: boolean;
  /** The server's name, for the turned-off message; its address without one. */
  serverName?: string;
  status: QuickConnectStatus;
  onNewCode: () => void;
  onBack?: () => void;
}

/** The Quick Connect code and a QR code a phone scans to approve it. */
export const TVQRCodeDisplay: React.FC<TVQRCodeDisplayProps> = ({
  serverUrl,
  code,
  serverId,
  qrPending,
  serverName,
  status,
  onNewCode,
  onBack,
}) => {
  // Counted from when the code is shown, whatever the polling does, so a
  // stopped attempt never leaves a dead code up.
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    const timer = setTimeout(
      () => setExpired(true),
      QUICK_CONNECT_CODE_LIFETIME_MS,
    );
    return () => clearTimeout(timer);
  }, [code]);
  useEffect(() => {
    if (status === "expired") setExpired(true);
  }, [status]);

  useTVBackPress(() => {
    if (!onBack) return false;
    onBack();
    return true;
  }, [onBack]);

  if (status === "disabled") {
    return (
      <TVSignInPage
        title={t("login.login_with_code")}
        message={t("companion_login.error_quick_connect_disabled", {
          server: serverName || serverUrl,
        })}
      >
        {onBack ? (
          <View style={styles.action}>
            <TVPill
              label={t("common.back")}
              hasTVPreferredFocus
              onPress={onBack}
            />
          </View>
        ) : null}
      </TVSignInPage>
    );
  }

  if (status === "authenticating" || status === "signed-in") {
    return (
      <TVSignInPage title={t("pairing.logging_in")}>
        <ActivityIndicator size='large' color={tide.text} />
      </TVSignInPage>
    );
  }

  if (expired || status === "expired") {
    return (
      <TVSignInPage
        title={t("login.login_with_code")}
        message={t("pairing.code_expired")}
      >
        <View style={styles.action}>
          <TVPill
            look='primary'
            label={t("pairing.get_new_code")}
            hasTVPreferredFocus
            onPress={onNewCode}
          />
        </View>
      </TVSignInPage>
    );
  }

  return (
    <TVSignInPage
      title={t("login.login_with_code")}
      message={
        // Over http the camera would open the web client and have the
        // password typed in clear on the local network.
        /^https:\/\//i.test(serverUrl)
          ? t("pairing.scan_quick_connect")
          : t("pairing.scan_with_app")
      }
      wide
    >
      <View style={styles.ways}>
        <View style={styles.paper}>
          {qrPending ? (
            <ActivityIndicator
              testID='quick-connect-qr-loading'
              color={tide.bg}
              size='large'
              style={styles.pending}
            />
          ) : (
            <QRCode
              value={quickConnectPairingUrl(serverUrl, code, serverId)}
              size={QR_SIZE}
              color='#000000'
              backgroundColor='#FFFFFF'
            />
          )}
        </View>
        <View style={styles.byHand}>
          <TVText variant='display' tabular style={styles.code}>
            {code}
          </TVText>
          <TVText color='text2'>{t("login.quick_connect_instructions")}</TVText>
        </View>
      </View>
    </TVSignInPage>
  );
};

const styles = StyleSheet.create({
  action: { alignItems: "center" },
  ways: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(80),
  },
  // A QR code needs white around it to be read.
  paper: {
    padding: scaleSize(24),
    borderRadius: scaleSize(24),
    backgroundColor: "#FFFFFF",
  },
  pending: { width: QR_SIZE, height: QR_SIZE },
  byHand: { width: scaleSize(560), gap: scaleSize(16) },
  code: { letterSpacing: scaleSize(10) },
});
