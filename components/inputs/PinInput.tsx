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
import { Colors } from "@/constants/Colors";
import { NO_KEYBOARD_TOOLBAR } from "@/constants/Keyboard";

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
                style={[
                  styles.cell,
                  i === activeIndex && styles.activeCell,
                  i === activeIndex - 1 && styles.filledCell,
                ]}
              >
                <Text style={styles.digit}>{value[i]}</Text>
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
  container: {
    width: "100%",
  },
  hiddenInput: {
    position: "absolute",
    width: 1,
    height: 1,
    opacity: 0,
  },
  cells: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
  },
  cell: {
    width: 40,
    height: 48,
    borderWidth: 1,
    borderColor: "#374151",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#1F2937",
  },
  activeCell: {
    borderColor: Colors.primary,
  },
  filledCell: {
    borderColor: "#4B5563",
  },
  digit: {
    fontSize: 24,
    color: "white",
    fontWeight: "500",
  },
  cursor: {
    position: "absolute",
    width: 2,
    height: 24,
    backgroundColor: Colors.primary,
  },
});
