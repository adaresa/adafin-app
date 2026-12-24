import { type ComponentType, type Ref, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { tide } from "../colors";
import { radii, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";

export interface TextFieldProps extends Omit<TextInputProps, "style"> {
  /** What the field is for: its placeholder, and its name to a screen reader. */
  label: string;
  /** Shown instead of the label while the field is empty (an example address). */
  example?: string;
  /** What went wrong with what is typed, in plain words, under the field. */
  error?: string | null;
  /** False when the message isn't about what was typed: the field stays plain. */
  marksError?: boolean;
  /** Typed as dots, with a button that shows it. */
  password?: boolean;
  inputRef?: Ref<TextInputInstance>;
  /** A sheet's own text input (`BottomSheetTextInput`), so the sheet follows the keyboard. */
  as?: ComponentType<TextInputProps>;
  style?: StyleProp<ViewStyle>;
}

/** A form's text field: signing in, a server's address. A page's search is `SearchField`. */
export function TextField({
  label,
  example,
  error,
  marksError = true,
  password = false,
  inputRef,
  as,
  style,
  onFocus,
  onBlur,
  ...input
}: TextFieldProps) {
  const { t } = useTranslation();
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const Input = (as ?? TextInput) as typeof TextInput;

  // Android reads the live region below by itself.
  useEffect(() => {
    if (error && Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(error);
    }
  }, [error]);

  return (
    <View style={style}>
      <View
        style={[
          styles.field,
          focused && styles.focused,
          error && marksError ? styles.wrong : null,
        ]}
      >
        <Input
          ref={inputRef}
          placeholder={example ?? label}
          accessibilityLabel={label}
          placeholderTextColor={tide.text3}
          selectionColor={tide.accentText}
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          autoCapitalize='none'
          autoCorrect={false}
          secureTextEntry={password && !shown}
          clearButtonMode={password ? "never" : "while-editing"}
          onFocus={(event) => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            onBlur?.(event);
          }}
          style={styles.input}
          {...input}
        />
        {password ? (
          <Pressable
            onPress={() => setShown(!shown)}
            style={styles.reveal}
            accessibilityRole='button'
            accessibilityLabel={t(
              shown
                ? "adafin.design.hide_password"
                : "adafin.design.show_password",
            )}
          >
            <TideIcon
              name={shown ? "hidePassword" : "showPassword"}
              size={20}
              color={tide.text2}
            />
          </Pressable>
        ) : null}
      </View>
      {/* Always there: Android reads out a change in a live region, not a new one. */}
      <View accessibilityLiveRegion='polite'>
        {error ? (
          <TideText variant='secondary' color='danger' style={styles.error}>
            {error}
          </TideText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.buttonHeight + 2,
    borderRadius: radii.group,
    borderWidth: 1,
    borderColor: tide.outline,
    backgroundColor: tide.surface,
  },
  focused: { borderColor: tide.accentText },
  wrong: { borderColor: tide.danger },
  input: {
    flex: 1,
    alignSelf: "stretch",
    paddingHorizontal: 16,
    paddingVertical: 12,
    color: tide.text,
    fontSize: 17,
  },
  reveal: {
    width: sizes.minTarget + 8,
    alignSelf: "stretch",
    alignItems: "center",
    justifyContent: "center",
  },
  error: { marginTop: 8, marginHorizontal: 4 },
});
