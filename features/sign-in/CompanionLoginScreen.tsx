import axios from "axios";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { useAtomValue } from "jotai";
import type React from "react";
import {
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { PinInput } from "@/components/inputs/PinInput";
import { ADAFIN_FEATURES } from "@/constants/Features";
import { NO_KEYBOARD_TOOLBAR } from "@/constants/Keyboard";
import { tide, withAlpha } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { layout, radii } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import {
  approveQuickConnectCode,
  isQuickConnectEnabled,
} from "@/utils/jellyfin/quickConnect";
import { writeErrorLog } from "@/utils/log";
import {
  parsePairingCode,
  stripUrlCredentials,
} from "@/utils/quickConnectPairing";

type ScreenState =
  | "scanning"
  | "no-permission"
  | "manual"
  | "confirm"
  | "success"
  | "error";

type ExpoCameraModule = typeof import("expo-camera");

// expo-camera is not linked while TV QR sign-in is off; then the code is typed.
const ExpoCamera: ExpoCameraModule | null =
  Platform.isTV || !ADAFIN_FEATURES.tvQrSignIn ? null : require("expo-camera");

const serverLabel = (url: string) =>
  stripUrlCredentials(url).replace(/^https?:\/\//i, "");

/** Jellyfin hands out server ids with and without dashes. */
const sameServerId = (a: string, b: string) =>
  a.replace(/-/g, "").toLowerCase() === b.replace(/-/g, "").toLowerCase();

/** A step with nothing to fill in: what happened, and what to do next. */
function PairingMessage({
  title,
  message,
  children,
}: {
  title: string;
  message?: string | null;
  children: ReactNode;
}) {
  return (
    <View style={[styles.page, styles.message]}>
      <TideText
        variant='detailTitle'
        accessibilityRole='header'
        style={styles.centered}
      >
        {title}
      </TideText>
      {message ? (
        <TideText variant='bodySmall' color='text2' style={styles.centered}>
          {message}
        </TideText>
      ) : null}
      <View style={styles.actions}>{children}</View>
    </View>
  );
}

/** Approves a TV's Quick Connect code with this phone's session. */
export const CompanionLoginScreen: React.FC = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);

  const [screenState, setScreenState] = useState<ScreenState>(
    ExpoCamera ? "scanning" : "manual",
  );
  const [code, setCode] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  // Android reads the live region under the code by itself.
  useEffect(() => {
    if (errorMessage && Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(errorMessage);
    }
  }, [errorMessage]);
  const [authorizing, setAuthorizing] = useState(false);
  const authorizingRef = useRef(false);
  // Fabric reuses a text input's native view and sets the id again only
  // when it changed.
  const instanceId = useId();
  const toolbarId = `${NO_KEYBOARD_TOOLBAR}-${instanceId}`;
  // The home stack draws a transparent header over the screen on iOS.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const headerInset = Platform.OS === "ios" ? headerHeight : 0;

  const server = serverLabel(api?.basePath ?? "");

  // A refused permission answers false without asking again.
  const cameraAllowed = useCallback(async () => {
    if (!ExpoCamera) return false;
    const { Camera } = ExpoCamera;
    try {
      const current = await Camera.getCameraPermissionsAsync();
      if (current.granted || !current.canAskAgain) return current.granted;
      return (await Camera.requestCameraPermissionsAsync()).granted;
    } catch {
      return false;
    }
  }, []);

  // Someone who already went on to type the code stays there.
  useEffect(() => {
    if (!ExpoCamera) return;
    void cameraAllowed().then((allowed) => {
      if (!allowed) {
        setScreenState((state) =>
          state === "scanning" ? "no-permission" : state,
        );
      }
    });
  }, [cameraAllowed]);

  /** The scan did not give a code to approve: only another scan helps. */
  const showScanError = useCallback((message: string) => {
    setErrorMessage(message);
    setScreenState("error");
  }, []);

  const handleBarCodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (screenState !== "scanning") return;

      const scanned = parsePairingCode(data);
      if (!scanned) {
        showScanError(t("companion_login.error_invalid_qr"));
        return;
      }
      // An older TV waits for a password over the network, which is never sent.
      if (scanned.kind === "legacy") {
        showScanError(t("companion_login.error_old_tv"));
        return;
      }
      // Only the id: the TV may reach the server through another address,
      // and the QR code's address is never contacted.
      if (
        scanned.serverId &&
        user?.ServerId &&
        !sameServerId(scanned.serverId, user.ServerId)
      ) {
        showScanError(
          t("companion_login.error_other_server", {
            server: serverLabel(scanned.serverUrl),
          }),
        );
        return;
      }
      setCode(scanned.code);
      setErrorMessage(null);
      setScreenState("confirm");
    },
    [screenState, showScanError, t, user?.ServerId],
  );

  const handleAuthorize = useCallback(async () => {
    const trimmed = code.replace(/\s/g, "");
    if (!api || !trimmed) {
      setErrorMessage(t("companion_login.error_generic"));
      return;
    }

    // A second approval of the same code answers 500.
    if (authorizingRef.current) return;
    authorizingRef.current = true;
    setAuthorizing(true);
    setErrorMessage(null);
    try {
      // With Quick Connect off the approval answers 401, which the session
      // handling takes for an expired token.
      if (!(await isQuickConnectEnabled(api))) {
        setErrorMessage(
          t("companion_login.error_quick_connect_disabled", { server }),
        );
        return;
      }
      const result = await approveQuickConnectCode(api, trimmed);
      if (result === "approved") {
        setScreenState("success");
        return;
      }
      setErrorMessage(
        result === "unknown-code"
          ? t("companion_login.error_code_not_waiting")
          : t("companion_login.error_generic"),
      );
    } catch (error) {
      writeErrorLog(
        `Quick Connect approval failed: ${error instanceof Error ? error.message : error}`,
      );
      setErrorMessage(
        axios.isAxiosError(error) && !error.response
          ? t("home.server_unreachable_message")
          : t("companion_login.error_generic"),
      );
    } finally {
      authorizingRef.current = false;
      setAuthorizing(false);
    }
  }, [api, code, server, t]);

  // Through the permission again, so a refused one never shows a black camera.
  const handleScanAgain = useCallback(async () => {
    setCode("");
    setErrorMessage(null);
    if (!ExpoCamera) {
      setScreenState("manual");
      return;
    }
    setScreenState((await cameraAllowed()) ? "scanning" : "no-permission");
  }, [cameraAllowed]);

  const handleDone = useCallback(() => {
    router.back();
  }, [router]);

  const handleEnterCodeManually = useCallback(() => {
    setCode("");
    setErrorMessage(null);
    setScreenState("manual");
  }, []);

  if (screenState === "no-permission") {
    return (
      <PairingMessage
        title={t("companion_login.error_permission_denied")}
        message={t("companion_login.error_permission_message")}
      >
        <Button
          label={t("companion_login.enter_code_manually")}
          onPress={handleEnterCodeManually}
        />
        {Platform.OS === "ios" ? (
          <Button
            variant='quiet'
            label={t("companion_login.open_settings")}
            onPress={() => Linking.openSettings()}
          />
        ) : null}
      </PairingMessage>
    );
  }

  if (screenState === "success") {
    return (
      <PairingMessage
        title={t("companion_login.success_title")}
        message={t("companion_login.pairing_tv_connecting")}
      >
        <Button label={t("companion_login.done")} onPress={handleDone} />
      </PairingMessage>
    );
  }

  if (screenState === "error") {
    return (
      <PairingMessage
        title={t("companion_login.error_title")}
        message={errorMessage}
      >
        <Button
          label={t("companion_login.scan_again")}
          onPress={handleScanAgain}
        />
        <Button
          variant='quiet'
          label={t("companion_login.enter_code_manually")}
          onPress={handleEnterCodeManually}
        />
      </PairingMessage>
    );
  }

  const CameraView = ExpoCamera?.CameraView;

  if (screenState === "scanning" && CameraView) {
    return (
      <View style={[styles.page, styles.scanner]}>
        <CameraView
          style={StyleSheet.absoluteFill}
          onBarcodeScanned={handleBarCodeScanned}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        />
        <View
          pointerEvents='none'
          style={[StyleSheet.absoluteFill, styles.dim]}
        />
        <View pointerEvents='none' style={styles.frame} />
        <TideText variant='body' style={styles.centered}>
          {t("companion_login.align_qr")}
        </TideText>
        <Button
          variant='quiet'
          label={t("companion_login.enter_code_manually")}
          onPress={handleEnterCodeManually}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior='padding'
      // Android's page starts under its header, which the view can't see.
      keyboardVerticalOffset={Platform.OS === "ios" ? 0 : headerHeight}
    >
      <ScrollView
        testID='pairing-approval'
        // The header's height on both sides keeps the card mid-screen and
        // the title below the header with the keyboard up.
        contentContainerStyle={[
          styles.approval,
          { paddingVertical: 24 + headerInset },
        ]}
        keyboardShouldPersistTaps='handled'
      >
        <TideText
          variant='detailTitle'
          accessibilityRole='header'
          style={styles.centered}
        >
          {t("companion_login.login_as", { username: user?.Name ?? "" })}
        </TideText>
        <TideText variant='bodySmall' color='text2' style={styles.server}>
          {t("companion_login.on_server", { server })}
        </TideText>
        <TideText variant='secondary' color='text2' style={styles.centered}>
          {t("companion_login.pairing_code_label")}
        </TideText>
        {screenState === "manual" ? (
          <PinInput
            testID='pairing-code'
            value={code}
            onChangeText={(next) => {
              setCode(next);
              setErrorMessage(null);
            }}
            inBottomSheet={false}
            inputAccessoryViewID={toolbarId}
            onSubmitEditing={handleAuthorize}
            editable={!authorizing}
            accessibilityLabel={t("companion_login.pairing_code_label")}
            autoFocus
          />
        ) : (
          <TideText variant='largeTitle' tabular style={styles.code}>
            {code}
          </TideText>
        )}
        {/* Always there: Android reads out a change in a live region, not a new one. */}
        <View accessibilityLiveRegion='polite'>
          {errorMessage ? (
            <TideText
              variant='secondary'
              color='danger'
              style={styles.centered}
            >
              {errorMessage}
            </TideText>
          ) : null}
        </View>
        <View style={styles.actions}>
          <Button
            label={t("companion_login.authorize_button")}
            onPress={handleAuthorize}
            disabled={!code.trim()}
            loading={authorizing}
          />
          {ExpoCamera ? (
            <Button
              variant='quiet'
              label={t("companion_login.scan_again")}
              onPress={handleScanAgain}
              disabled={authorizing}
            />
          ) : null}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  message: {
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: layout.screenMargin,
  },
  centered: { textAlign: "center" },
  actions: { alignSelf: "stretch", gap: 10, marginTop: 18 },
  approval: {
    flexGrow: 1,
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: layout.screenMargin,
  },
  server: { textAlign: "center", marginBottom: 18 },
  code: { textAlign: "center", letterSpacing: 6 },
  scanner: {
    alignItems: "center",
    justifyContent: "center",
    gap: 24,
    paddingHorizontal: layout.screenMargin,
  },
  // Over a live picture, whatever is in front of the camera.
  dim: { backgroundColor: withAlpha(tide.bg, 0.6) },
  frame: {
    width: 250,
    height: 250,
    borderRadius: radii.group,
    borderWidth: 2,
    borderColor: tide.text,
  },
});
