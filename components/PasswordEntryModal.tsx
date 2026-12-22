import { BottomSheetModal, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { tide } from "@/design/colors";
import { useHaptic } from "@/hooks/useHaptic";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import { Button } from "./Button";
import { Text } from "./common/Text";
import { KeyboardSheet } from "./KeyboardSheet";

interface PasswordEntryModalProps {
  visible: boolean;
  onClose: () => void;
  onSubmit: (password: string) => Promise<void>;
  username: string;
}

export const PasswordEntryModal: React.FC<PasswordEntryModalProps> = ({
  visible,
  onClose,
  onSubmit,
  username,
}) => {
  const { t } = useTranslation();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const errorHaptic = useHaptic("error");

  useEffect(() => {
    if (visible) {
      setPassword("");
      setError(null);
    }
  }, [visible]);
  const handleDismissed = useSheetOpenState(bottomSheetModalRef, visible);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index === -1) {
        setPassword("");
        setError(null);
        onClose();
      }
    },
    [onClose],
  );

  const handleSubmit = async () => {
    if (!password) {
      setError(t("password.enter_password"));
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      await onSubmit(password);
      setPassword("");
    } catch {
      errorHaptic();
      setError(t("password.invalid_password"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      onDismiss={handleDismissed}
      iosSnapPoint='50%'
      onChange={handleSheetChanges}
    >
      <View className='flex-1'>
        <View className='mb-6'>
          <Text className='font-bold text-2xl text-neutral-100'>
            {t("password.enter_password")}
          </Text>
          <Text className='text-neutral-400 mt-1'>
            {t("password.enter_password_for", { username })}
          </Text>
        </View>

        <View className='p-4 border border-neutral-800 rounded-xl bg-neutral-900 mb-4'>
          <Text className='text-neutral-400 text-sm mb-2'>
            {t("login.password_placeholder")}
          </Text>
          <BottomSheetTextInput
            value={password}
            onChangeText={(text) => {
              setPassword(text);
              setError(null);
            }}
            placeholder={t("login.password_placeholder")}
            placeholderTextColor='#6B7280'
            secureTextEntry
            autoFocus
            autoCapitalize='none'
            autoCorrect={false}
            style={{
              backgroundColor: "#1F2937",
              borderRadius: 8,
              padding: 12,
              color: "white",
              fontSize: 16,
            }}
            onSubmitEditing={handleSubmit}
            returnKeyType='done'
          />
          {error && <Text className='text-red-500 mt-2'>{error}</Text>}
        </View>

        <View className='flex-row gap-3'>
          <Button
            onPress={onClose}
            color='black'
            className='flex-1'
            disabled={isLoading}
          >
            {t("common.cancel")}
          </Button>
          <Button
            onPress={handleSubmit}
            color='purple'
            className='flex-1'
            disabled={isLoading || !password}
          >
            {isLoading ? (
              <ActivityIndicator size='small' color={tide.onAccent} />
            ) : (
              t("common.login")
            )}
          </Button>
        </View>
      </View>
    </KeyboardSheet>
  );
};
