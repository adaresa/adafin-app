import { Ionicons } from "@expo/vector-icons";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
import { requireOptionalNativeModule } from "expo-modules-core";
import type React from "react";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { toast } from "sonner-native";
import { SheetModal } from "@/components/common/SheetModal";
import type { QuickConnectStatus } from "@/hooks/useQuickConnect";
import { Button } from "../../components/Button";
import { Text } from "../../components/common/Text";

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
  const insets = useSafeAreaInsets();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const snapPoints = useMemo(() => ["50%"], []);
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

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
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
    <SheetModal
      ref={bottomSheetModalRef}
      snapPoints={snapPoints}
      onChange={handleSheetChanges}
      handleIndicatorStyle={{ backgroundColor: "white" }}
      backgroundStyle={{ backgroundColor: "#171717" }}
      backdropComponent={renderBackdrop}
    >
      <BottomSheetView
        style={{
          flex: 1,
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
          paddingBottom: Math.max(16, insets.bottom),
        }}
      >
        <View className='flex-1'>
          <Text className='font-bold text-2xl text-neutral-100'>
            {t("login.quick_connect")}
          </Text>
          {showCode ? (
            <>
              <TouchableOpacity
                className='mt-6 p-6 border border-neutral-800 rounded-xl bg-neutral-900 flex flex-row items-center justify-center'
                onPress={copyCode}
              >
                <Text
                  className='text-center font-bold text-5xl text-neutral-100'
                  style={{ letterSpacing: 10 }}
                >
                  {code ?? lastCodeRef.current}
                </Text>
                <Ionicons
                  name='copy-outline'
                  size={22}
                  color='white'
                  style={{ opacity: 0.4, marginLeft: 16 }}
                />
              </TouchableOpacity>
              <Text className='mt-2 text-neutral-500 text-center text-xs'>
                {t("login.tap_code_to_copy")}
              </Text>
              <Text className='mt-3 mb-5 text-neutral-400 text-center px-4'>
                {t("login.quick_connect_instructions")}
              </Text>
            </>
          ) : (
            <Text className='mt-6 mb-5 text-neutral-400 text-center px-4'>
              {disabled
                ? t("companion_login.error_quick_connect_disabled", {
                    server: serverName,
                  })
                : signingIn
                  ? t("common.loading")
                  : t("pairing.code_expired")}
            </Text>
          )}
          {expired && (
            <Button className='mb-3' color='purple' onPress={onNewCode}>
              {t("pairing.get_new_code")}
            </Button>
          )}
          <Button className='mt-auto' color='purple' onPress={onClose}>
            {showCode ? t("login.got_it") : t("common.close")}
          </Button>
        </View>
      </BottomSheetView>
    </SheetModal>
  );
};
