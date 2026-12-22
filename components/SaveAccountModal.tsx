import { Ionicons } from "@expo/vector-icons";
import { BottomSheetModal } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, View } from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { tide } from "@/design/colors";
import type { AccountSecurityType } from "@/utils/secureCredentials";
import { Button } from "./Button";
import { Text } from "./common/Text";
import { PinInput } from "./inputs/PinInput";
import { KeyboardSheet } from "./KeyboardSheet";

interface SaveAccountModalProps {
  visible: boolean;
  onClose: () => void;
  onSave: (securityType: AccountSecurityType, pinCode?: string) => void;
  username: string;
}

interface SecurityOption {
  type: AccountSecurityType;
  titleKey: string;
  descriptionKey: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const SECURITY_OPTIONS: SecurityOption[] = [
  {
    type: "none",
    titleKey: "save_account.no_protection",
    descriptionKey: "save_account.no_protection_desc",
    icon: "flash-outline",
  },
  {
    type: "pin",
    titleKey: "save_account.pin_code",
    descriptionKey: "save_account.pin_code_desc",
    icon: "keypad-outline",
  },
  {
    type: "password",
    titleKey: "save_account.password",
    descriptionKey: "save_account.password_desc",
    icon: "lock-closed-outline",
  },
];

export const SaveAccountModal: React.FC<SaveAccountModalProps> = ({
  visible,
  onClose,
  onSave,
  username,
}) => {
  const { t } = useTranslation();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const [selectedType, setSelectedType] = useState<AccountSecurityType>("none");
  const [pinCode, setPinCode] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);

  const isPresentedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      bottomSheetModalRef.current?.present();
    } else if (isPresentedRef.current) {
      bottomSheetModalRef.current?.dismiss();
      isPresentedRef.current = false;
    }
  }, [visible]);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index >= 0) {
        isPresentedRef.current = true;
      } else if (index === -1 && isPresentedRef.current) {
        isPresentedRef.current = false;
        resetState();
        onClose();
      }
    },
    [onClose],
  );

  const resetState = () => {
    setSelectedType("none");
    setPinCode("");
    setPinError(null);
  };

  const handleOptionSelect = (type: AccountSecurityType) => {
    setSelectedType(type);
    setPinCode("");
    setPinError(null);
  };

  const handleSave = () => {
    if (selectedType === "pin") {
      if (pinCode.length !== 4) {
        setPinError(t("pin.enter_4_digits") || "Enter 4 digits");
        return;
      }
      onSave("pin", pinCode);
    } else {
      onSave(selectedType);
    }
    resetState();
  };

  const handleCancel = () => {
    resetState();
    onClose();
  };

  const canSave = () => {
    if (selectedType === "pin") {
      return pinCode.length === 4;
    }
    return true;
  };

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      iosSnapPoint='70%'
      onChange={handleSheetChanges}
    >
      <DismissKeyboardArea style={{ flex: 1 }}>
        <View className='mb-4'>
          <Text className='font-bold text-2xl text-neutral-100'>
            {t("save_account.title")}
          </Text>
          <Text className='text-neutral-400 mt-1'>{username}</Text>
        </View>

        {selectedType === "pin" ? (
          <View className='flex-1'>
            <View className='p-4 border border-neutral-800 rounded-xl bg-neutral-900 mb-4'>
              <Text className='text-neutral-100 text-center text-lg mb-4'>
                {t("pin.setup_pin")}
              </Text>
              <PinInput
                value={pinCode}
                onChangeText={setPinCode}
                length={4}
                style={{ paddingHorizontal: 16 }}
                autoFocus
              />
              {pinError && (
                <Text className='text-red-500 text-center mt-3'>
                  {pinError}
                </Text>
              )}
            </View>
          </View>
        ) : (
          <View className='flex-1'>
            <Text className='text-neutral-400 mb-3'>
              {t("save_account.security_option")}
            </Text>
            <View className='bg-neutral-800 rounded-xl overflow-hidden'>
              {SECURITY_OPTIONS.map((option, index) => (
                <TouchableOpacity
                  key={option.type}
                  onPress={() => handleOptionSelect(option.type)}
                  className={`flex-row items-center p-4 ${
                    index < SECURITY_OPTIONS.length - 1
                      ? "border-b border-neutral-700"
                      : ""
                  }`}
                >
                  <View className='w-10 h-10 bg-neutral-700 rounded-full items-center justify-center mr-3'>
                    <Ionicons name={option.icon} size={20} color='white' />
                  </View>
                  <View className='flex-1'>
                    <Text className='text-neutral-100 font-medium'>
                      {t(option.titleKey)}
                    </Text>
                    <Text className='text-neutral-400 text-sm'>
                      {t(option.descriptionKey)}
                    </Text>
                  </View>
                  <View
                    className={`w-6 h-6 rounded-full border-2 items-center justify-center ${
                      selectedType === option.type
                        ? "border-purple-600 bg-purple-600"
                        : "border-neutral-500"
                    }`}
                  >
                    {selectedType === option.type && (
                      <Ionicons
                        name='checkmark'
                        size={14}
                        color={tide.onAccent}
                      />
                    )}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        <View className='flex-row gap-3 mt-4'>
          <Button onPress={handleCancel} color='black' className='flex-1'>
            {t("save_account.cancel_button")}
          </Button>
          <Button
            onPress={handleSave}
            color='purple'
            className='flex-1'
            disabled={!canSave()}
          >
            {t("save_account.save_button")}
          </Button>
        </View>
      </DismissKeyboardArea>
    </KeyboardSheet>
  );
};
