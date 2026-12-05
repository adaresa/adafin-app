import { BottomSheetModal } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Alert,
  Animated,
  Keyboard,
  TouchableOpacity,
  View,
} from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { useHaptic } from "@/hooks/useHaptic";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import { verifyAccountPIN } from "@/utils/secureCredentials";
import { Button } from "./Button";
import { Text } from "./common/Text";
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
  const [isVerifying, setIsVerifying] = useState(false);
  const shakeAnimation = useRef(new Animated.Value(0)).current;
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

  const handlePinChange = async (value: string) => {
    setPinCode(value);
    setError(null);

    if (value.length === 4) {
      setIsVerifying(true);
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
        setIsVerifying(false);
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
      onDismiss={handleDismissed}
      iosSnapPoint='50%'
      onChange={handleSheetChanges}
    >
      <DismissKeyboardArea style={{ flex: 1 }}>
        <View className='mb-6'>
          <Text className='font-bold text-2xl text-neutral-100'>
            {t("pin.enter_pin")}
          </Text>
          <Text className='text-neutral-400 mt-1'>
            {t("pin.enter_pin_for", { username })}
          </Text>
        </View>

        <Animated.View
          style={{ transform: [{ translateX: shakeAnimation }] }}
          className='p-4 border border-neutral-800 rounded-xl bg-neutral-900 mb-4'
        >
          <PinInput
            value={pinCode}
            onChangeText={handlePinChange}
            length={4}
            style={{ paddingHorizontal: 16 }}
            autoFocus
          />
          {error && (
            <Text className='text-red-500 text-center mt-3'>{error}</Text>
          )}
          {isVerifying && (
            <Text className='text-neutral-400 text-center mt-3'>
              {t("common.verifying") || "Verifying..."}
            </Text>
          )}
        </Animated.View>

        <TouchableOpacity onPress={handleForgotPIN} className='mb-4'>
          <Text className='text-purple-400 text-center'>
            {t("pin.forgot_pin")}
          </Text>
        </TouchableOpacity>

        <Button onPress={onClose} color='black'>
          {t("common.cancel")}
        </Button>
      </DismissKeyboardArea>
    </KeyboardSheet>
  );
};
