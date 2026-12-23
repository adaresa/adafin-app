import React, { useRef } from "react";
import {
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide, withAlpha } from "@/design/colors";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "../hooks/useTVFocusAnimation";
import {
  type TVSettingsItemBaseProps,
  TVSettingsLabel,
  tvSettingsRow,
} from "./TVSettingsItem";

export interface TVSettingsTextInputProps extends TVSettingsItemBaseProps {
  value: string;
  placeholder?: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  secureTextEntry?: boolean;
}

export const TVSettingsTextInput: React.FC<TVSettingsTextInputProps> = ({
  label,
  value,
  placeholder,
  onChangeText,
  onBlur,
  secureTextEntry,
  disabled,
  disabledByAdmin,
}) => {
  const isDisabled = disabled || disabledByAdmin;
  const typography = useScaledTVTypography();
  const inputRef = useRef<TextInputInstance>(null);
  const { focused, handleFocus, handleBlur } = useTVFocusAnimation();
  const blur = () => {
    handleBlur();
    onBlur?.();
  };
  // Android's field takes the remote itself; around it, a button would be a second stop.
  const standsOnBox = Platform.OS === "ios" && !isDisabled;

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      onFocus={handleFocus}
      onBlur={blur}
      disabled={isDisabled}
      focusable={standsOnBox}
      accessible={standsOnBox}
      style={[styles.box, isDisabled && tvSettingsRow.disabled]}
    >
      <View style={styles.label}>
        <TVSettingsLabel label={label} disabledByAdmin={disabledByAdmin} />
      </View>
      <TextInput
        ref={inputRef}
        value={value}
        placeholder={placeholder}
        placeholderTextColor={tide.text3}
        onChangeText={onChangeText}
        onFocus={handleFocus}
        onBlur={blur}
        editable={!isDisabled}
        secureTextEntry={secureTextEntry}
        accessibilityLabel={label}
        autoCapitalize='none'
        autoCorrect={false}
        style={[
          styles.input,
          { fontSize: typography.body },
          focused && styles.lit,
        ]}
      />
    </Pressable>
  );
};

const styles = StyleSheet.create({
  box: {
    gap: scaleSize(12),
    paddingHorizontal: scaleSize(28),
    paddingVertical: scaleSize(14),
  },
  // The label grows in a row; here it stands over the field.
  label: { flexDirection: "row" },
  input: {
    minHeight: scaleSize(80),
    paddingHorizontal: scaleSize(28),
    paddingVertical: scaleSize(12),
    borderRadius: scaleSize(18),
    borderWidth: scaleSize(4),
    borderColor: "transparent",
    backgroundColor: withAlpha(tide.text, 0.1),
    color: tide.text,
  },
  lit: { borderColor: tide.text },
});
