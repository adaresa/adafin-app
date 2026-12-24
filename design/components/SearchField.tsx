import type { Ref } from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  type StyleProp,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
  type ViewStyle,
} from "react-native";
import { tide } from "../colors";
import { layout, sizes } from "../space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "../type";
import { TideIcon } from "./TideIcon";

export interface SearchFieldProps {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  /** The keyboard's Search key. */
  onSubmit?: (text: string) => void;
  inputRef?: Ref<TextInputInstance>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A page's search field: Read's All series and the Search tab. */
export function SearchField({
  value,
  onChangeText,
  placeholder,
  onSubmit,
  inputRef,
  style,
  testID,
}: SearchFieldProps) {
  const { t } = useTranslation();
  // Only iOS's field has a clear button of its own (`clearButtonMode`).
  const ownClearButton = Platform.OS !== "ios";
  return (
    <View style={[styles.field, style]}>
      <TideIcon name='search' size={16} color={tide.text2} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={
          onSubmit ? (event) => onSubmit(event.nativeEvent.text) : undefined
        }
        placeholder={placeholder}
        placeholderTextColor={tide.text3}
        style={styles.input}
        autoCapitalize='none'
        autoCorrect={false}
        clearButtonMode='while-editing'
        returnKeyType='search'
        selectionColor={tide.accentText}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        accessibilityLabel={placeholder}
        testID={testID}
      />
      {ownClearButton && value !== "" ? (
        <Pressable
          onPress={() => onChangeText("")}
          hitSlop={10}
          accessibilityRole='button'
          accessibilityLabel={t("adafin.search.clear")}
          style={styles.clear}
        >
          <TideIcon name='close' size={12} color={tide.bg} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: sizes.buttonSmallHeight + 4,
    marginHorizontal: layout.screenMargin,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: tide.surface2,
  },
  clear: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.text3,
  },
  input: {
    flex: 1,
    // A browser's own field is wider than a narrow box and would run out of it.
    minWidth: 0,
    color: tide.text,
    fontSize: 16,
    paddingVertical: 8,
  },
});
