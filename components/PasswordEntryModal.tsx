import { BottomSheetModal, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { Button } from "@/design/components/Button";
import { TextField } from "@/design/components/TextField";
import { useHaptic } from "@/hooks/useHaptic";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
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
      title={t("password.enter_password")}
      subtitle={t("password.enter_password_for", { username })}
      onClose={onClose}
      onDismiss={handleDismissed}
      onChange={handleSheetChanges}
    >
      <TextField
        as={BottomSheetTextInput}
        label={t("login.password_placeholder")}
        password
        error={error}
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setError(null);
        }}
        autoFocus
        textContentType='password'
        autoComplete='current-password'
        onSubmitEditing={handleSubmit}
        returnKeyType='go'
      />
      <Button
        label={t("common.login")}
        onPress={handleSubmit}
        loading={isLoading}
        disabled={!password}
        style={styles.action}
      />
    </KeyboardSheet>
  );
};

const styles = StyleSheet.create({
  action: { marginTop: 20 },
});
