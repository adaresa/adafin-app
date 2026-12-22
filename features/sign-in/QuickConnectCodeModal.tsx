import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { requireOptionalNativeModule } from "expo-modules-core";
import type React from "react";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { toast } from "sonner-native";
import { KeyboardSheet } from "@/components/KeyboardSheet";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";
import { tabularNums } from "@/design/type";
import type { QuickConnectStatus } from "@/hooks/useQuickConnect";

interface Props {
  /** Null when hidden. */
  code: string | null;
  status: QuickConnectStatus;
  serverName: string;
  onNewCode: () => void;
  onClose: () => void;
}

// A sheet, not a native Alert, so it can dismiss itself once authorized.
export const QuickConnectCodeModal: React.FC<Props> = ({
  code,
  status,
  serverName,
  onNewCode,
  onClose,
}) => {
  const { t } = useTranslation();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const isPresentedRef = useRef(false);
  // Stop resets the provider to idle; keep the message while dismissing or
  // while a new code is on its way.
  const lastStatusRef = useRef(status);
  if (status !== "idle") lastStatusRef.current = status;
  const displayStatus = status === "idle" ? lastStatusRef.current : status;
  const expired = displayStatus === "expired";
  const disabled = displayStatus === "disabled";
  const signingIn =
    displayStatus === "authenticating" || displayStatus === "signed-in";
  const showCode = !expired && !disabled && !signingIn;

  // So the dismiss animation doesn't flash empty.
  const lastCodeRef = useRef<string | null>(null);
  if (code) lastCodeRef.current = code;
  const shownCode = code ?? lastCodeRef.current ?? "";

  useEffect(() => {
    if (code) {
      bottomSheetModalRef.current?.present();
    } else if (isPresentedRef.current) {
      bottomSheetModalRef.current?.dismiss();
      isPresentedRef.current = false;
    }
  }, [code]);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index >= 0) {
        isPresentedRef.current = true;
      } else if (index === -1 && isPresentedRef.current) {
        isPresentedRef.current = false;
        onClose();
      }
    },
    [onClose],
  );

  const copyCode = useCallback(async () => {
    const value = code ?? lastCodeRef.current;
    if (!value) return;
    // Builds without the expo-clipboard native module: importing it would throw.
    if (!requireOptionalNativeModule("ExpoClipboard")) return;
    const Clipboard = await import("expo-clipboard");
    await Clipboard.setStringAsync(value);
    toast.success(t("login.code_copied"));
  }, [code, t]);

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      title={t("login.login_with_code")}
      subtitle={
        showCode
          ? t("login.quick_connect_instructions")
          : disabled
            ? t("companion_login.error_quick_connect_disabled", {
                server: serverName,
              })
            : signingIn
              ? t("common.loading")
              : t("pairing.code_expired")
      }
      onClose={onClose}
      onChange={handleSheetChanges}
      typing={false}
    >
      {showCode ? (
        <PressableScale
          onPress={copyCode}
          style={styles.code}
          accessibilityRole='button'
          accessibilityLabel={[...shownCode].join(" ")}
          accessibilityHint={t("login.tap_code_to_copy")}
        >
          <TideText
            variant='largeTitle'
            style={styles.digits}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {shownCode}
          </TideText>
          <View style={styles.copy}>
            <TideIcon name='copy' size={14} color={tide.text2} />
            <TideText variant='secondary' color='text2'>
              {t("login.tap_code_to_copy")}
            </TideText>
          </View>
        </PressableScale>
      ) : null}
      {expired ? (
        <Button label={t("pairing.get_new_code")} onPress={onNewCode} />
      ) : null}
    </KeyboardSheet>
  );
};

const styles = StyleSheet.create({
  code: {
    alignItems: "center",
    gap: 12,
    paddingVertical: 28,
    paddingHorizontal: 16,
    borderRadius: radii.group,
    backgroundColor: tide.surface2,
  },
  digits: {
    fontFamily: undefined,
    fontSize: 44,
    lineHeight: 52,
    letterSpacing: 8,
    // The last digit's spacing would push the code off centre.
    marginRight: -8,
    ...tabularNums,
  },
  copy: { flexDirection: "row", alignItems: "center", gap: 6 },
});
