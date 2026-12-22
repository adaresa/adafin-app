import { BottomSheetModal } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Animated, Keyboard, Pressable, StyleSheet } from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";
import { useReduceMotion } from "@/design/useReduceMotion";
import { useHaptic } from "@/hooks/useHaptic";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import { verifyAccountPIN } from "@/utils/secureCredentials";
import { PinInput } from "./inputs/PinInput";
import { KeyboardSheet } from "./KeyboardSheet";

interface PINEntryModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess: () => void;
  onForgotPIN?: () => void;
  serverUrl: string;
  userId: string;
  username: string;
}

export const PINEntryModal: React.FC<PINEntryModalProps> = ({
  visible,
  onClose,
  onSuccess,
  onForgotPIN,
  serverUrl,
  userId,
  username,
}) => {
  const { t } = useTranslation();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const [pinCode, setPinCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const shakeAnimation = useRef(new Animated.Value(0)).current;
  const reduceMotion = useReduceMotion();
  const errorHaptic = useHaptic("error");
  const successHaptic = useHaptic("success");

  useEffect(() => {
    if (visible) {
      setPinCode("");
      setError(null);
    }
  }, [visible]);
  const handleDismissed = useSheetOpenState(bottomSheetModalRef, visible);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index === -1) {
        setPinCode("");
        setError(null);
        onClose();
      }
    },
    [onClose],
  );

  const shake = () => {
    if (reduceMotion) return;
    Animated.sequence([
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: -10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 0,
        duration: 50,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // The field stays editable meanwhile: Android drops the focus of one that
  // isn't, and a wrong PIN would leave no keyboard to try again with.
  const verifyingRef = useRef(false);

  const handlePinChange = async (value: string) => {
    if (verifyingRef.current) return;
    setPinCode(value);
    setError(null);

    if (value.length === 4) {
      verifyingRef.current = true;
      try {
        const isValid = await verifyAccountPIN(serverUrl, userId, value);
        if (isValid) {
          Keyboard.dismiss();
          successHaptic();
          onSuccess();
          setPinCode("");
        } else {
          errorHaptic();
          setError(t("pin.invalid_pin"));
          shake();
          setPinCode("");
        }
      } catch {
        errorHaptic();
        setError(t("pin.invalid_pin"));
        shake();
        setPinCode("");
      } finally {
        verifyingRef.current = false;
      }
    }
  };

  const handleForgotPIN = () => {
    Alert.alert(t("pin.forgot_pin"), t("pin.forgot_pin_desc"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.continue"),
        style: "destructive",
        onPress: () => {
          onClose();
          onForgotPIN?.();
        },
      },
    ]);
  };

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      title={t("pin.enter_pin")}
      subtitle={t("pin.enter_pin_for", { username })}
      onClose={onClose}
      onDismiss={handleDismissed}
      onChange={handleSheetChanges}
    >
      <DismissKeyboardArea>
        <Animated.View style={{ transform: [{ translateX: shakeAnimation }] }}>
          <PinInput
            value={pinCode}
            onChangeText={(value) => void handlePinChange(value)}
            length={4}
            autoFocus
            accessibilityLabel={t("pin.enter_pin")}
          />
        </Animated.View>
        {/* Always there, so an error does not move the sheet. */}
        <TideText
          variant='secondary'
          color='danger'
          style={styles.error}
          accessibilityLiveRegion='polite'
        >
          {error ?? " "}
        </TideText>
        <Pressable
          onPress={handleForgotPIN}
          style={styles.forgot}
          accessibilityRole='button'
        >
          <TideText variant='rowTitle' color='accentText'>
            {t("pin.forgot_pin")}
          </TideText>
        </Pressable>
      </DismissKeyboardArea>
    </KeyboardSheet>
  );
};

const styles = StyleSheet.create({
  error: { textAlign: "center", marginTop: 12 },
  forgot: {
    alignSelf: "center",
    justifyContent: "center",
    minHeight: sizes.minTarget,
    paddingHorizontal: 16,
  },
});
