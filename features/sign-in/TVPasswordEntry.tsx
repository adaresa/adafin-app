import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { scaleSize } from "@/utils/scaleSize";
import { createSubmission } from "@/utils/submission";
import { TVInput } from "./TVInput";

/** In a side panel: the password of a saved account. Kept to the top, clear of Android's keyboard. */
export const TVPasswordEntry: React.FC<{
  onSubmit: (password: string) => Promise<void>;
}> = ({ onSubmit }) => {
  const { t } = useTranslation();
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const submission = useRef(createSubmission()).current;

  useEffect(() => {
    submission.show();
    return () => {
      submission.dismiss();
    };
  }, [submission]);

  const submit = async () => {
    if (loading) return;
    if (!password) {
      setError(t("password.enter_password"));
      return;
    }
    // Two submits can land in one batch before `loading` reaches the button.
    if (!submission.start()) return;
    setLoading(true);
    setError(null);
    try {
      await onSubmit(password);
    } catch {
      setError(t("password.invalid_password"));
    } finally {
      submission.finish();
      setLoading(false);
    }
  };

  return (
    <View style={styles.entry}>
      <TVInput
        placeholder={t("login.password_placeholder")}
        value={password}
        onChangeText={(text) => {
          setPassword(text);
          setError(null);
        }}
        onSubmitEditing={() => void submit()}
        secureTextEntry
        autoCapitalize='none'
        autoCorrect={false}
        textContentType='password'
        returnKeyType='done'
        hasTVPreferredFocus
      />
      {error ? <TVText color='danger'>{error}</TVText> : null}
      <TVPill
        look='primary'
        label={t("login.login_button")}
        busy={loading}
        onPress={() => void submit()}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  entry: { gap: scaleSize(24), paddingHorizontal: scaleSize(56) },
});
