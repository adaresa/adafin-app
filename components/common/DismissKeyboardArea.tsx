import type React from "react";
import {
  Keyboard,
  Pressable,
  type StyleProp,
  type ViewStyle,
} from "react-native";

interface DismissKeyboardAreaProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** A tap on an empty part closes the keyboard (a number pad has no return key). */
export const DismissKeyboardArea: React.FC<DismissKeyboardAreaProps> = ({
  children,
  style,
}) => (
  <Pressable
    accessible={false}
    // Not a button on Android either: no click sound, no TalkBack focus.
    android_disableSound
    focusable={false}
    onPress={Keyboard.dismiss}
    style={style}
  >
    {children}
  </Pressable>
);
