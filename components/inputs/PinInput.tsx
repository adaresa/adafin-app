import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import React, { useCallback, useId, useImperativeHandle, useRef } from "react";
import {
  Pressable,
  type StyleProp,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { NO_KEYBOARD_TOOLBAR } from "@/constants/Keyboard";
import { tide } from "@/design/colors";
import { radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE, tabularNums } from "@/design/type";

interface PinInputProps
  extends Omit<TextInputProps, "value" | "onChangeText" | "style"> {
  value: string;
  onChangeText: (text: string) => void;
  length?: number;
  autoFocus?: boolean;
  style?: StyleProp<ViewStyle>;
  /** In a sheet the field must be the sheet's own input to move with the keyboard; elsewhere it throws. */
  inBottomSheet?: boolean;
}

export interface PinInputRef {
  focus: () => void;
}

// iOS shows no toolbar over its number pad, so the screen around it must offer a way out:
// a button kept above the keyboard, or a DismissKeyboardArea.
const PinInputComponent = React.forwardRef<PinInputRef, PinInputProps>(
  (props, ref) => {
    const {
      value,
      onChangeText,
      length = 6,
      style,
      autoFocus,
      inBottomSheet = true,
      ...rest
    } = props;
    const Input = inBottomSheet ? BottomSheetTextInput : TextInput;

    const inputRef = useRef<any>(null);
    const activeIndex = value.length;
    // A new id per mount: Fabric reuses the native view and its reuse clears the id, so the same id
    // would never be set back.
    const instanceId = useId();
    const toolbarId = `${NO_KEYBOARD_TOOLBAR}-${instanceId}`;

    const handlePress = useCallback(() => {
      inputRef.current?.focus();
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        focus: () => inputRef.current?.focus(),
      }),
      [],
    );

    return (
      <View style={[styles.container, style]}>
        <Input
          ref={inputRef}
          value={value}
          onChangeText={onChangeText}
          keyboardType='number-pad'
          // react-native-tvos adds a "Default" toolbar above every iOS number pad; the sheets around this
          // input keep their buttons above the keyboard instead.
          inputAccessoryViewID={toolbarId}
          maxLength={length}
          style={styles.hiddenInput}
          autoFocus={autoFocus}
          {...rest}
        />
        {/* Its own press, so a tap that opens the keyboard doesn't reach an area that closes it. */}
        <Pressable
          accessible={false}
          style={styles.cells}
          onPress={handlePress}
        >
          {Array(length)
            .fill(0)
            .map((_, i) => (
              <View
                key={i}
                style={[styles.cell, i === activeIndex && styles.activeCell]}
              >
                <Text
                  style={styles.digit}
                  maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
                >
                  {value[i]}
                </Text>
                {i === activeIndex && <View style={styles.cursor} />}
              </View>
            ))}
        </Pressable>
      </View>
    );
  },
);

PinInputComponent.displayName = "PinInput";

export const PinInput = PinInputComponent;

const styles = StyleSheet.create({
  container: { width: "100%" },
  hiddenInput: { position: "absolute", width: 1, height: 1, opacity: 0 },
  cells: { flexDirection: "row", justifyContent: "center", gap: 8 },
  cell: {
    flex: 1,
    maxWidth: 52,
    height: 60,
    borderWidth: 1,
    borderColor: tide.outline,
    borderRadius: radii.group,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  activeCell: { borderColor: tide.accentText },
  digit: { fontSize: 26, color: tide.text, fontWeight: "500", ...tabularNums },
  cursor: {
    position: "absolute",
    width: 2,
    height: 26,
    borderRadius: 1,
    backgroundColor: tide.accentText,
  },
});
