import { BlurView } from "expo-blur";
import type { PropsWithChildren } from "react";
import { Platform, type ViewProps } from "react-native";
// LegacyPressable: the responder claim below is written for its native press handling.
import { LegacyPressable as Pressable } from "react-native-gesture-handler";
import { useHaptic } from "@/hooks/useHaptic";

interface Props extends ViewProps {
  onPress?: () => void;
  onLongPress?: () => void;
  background?: boolean;
  size?: "default" | "large";
  hapticFeedback?: boolean;
}

/** Keeps the touch target at 44pt, since the large box is glyph-sized. */
const LARGE_HIT_SLOP = 10;

export const RoundButton: React.FC<PropsWithChildren<Props>> = ({
  background = true,
  onPress,
  onLongPress,
  children,
  size = "default",
  hapticFeedback = true,
  ...viewProps
}) => {
  const isLarge = size === "large";
  // Large is the header variant: glyph-sized like HeaderButton, spaced by HeaderButtonGroup.
  const buttonSize = isLarge ? "h-6 w-6" : "h-9 w-9";
  const lightHapticFeedback = useHaptic("light");

  const handlePress = () => {
    if (hapticFeedback) {
      lightHapticFeedback();
    }
    onPress?.();
  };

  // The RNGH Pressable (needed for macOS Catalyst headers) presses natively, outside the responder
  // system, so a parent RN touchable fired too; claiming the responder lets the innermost one win.
  const claimResponder = () => true;

  // Neither iOS nor Android draws a backdrop; the blur fallback below covers other platforms.
  if (Platform.OS === "ios" || Platform.OS === "android" || !background) {
    return (
      <Pressable
        onPress={handlePress}
        onLongPress={onLongPress}
        onStartShouldSetResponder={claimResponder}
        hitSlop={isLarge ? LARGE_HIT_SLOP : undefined}
        className={`rounded-full ${buttonSize} flex items-center justify-center`}
        {...(viewProps as any)}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={handlePress}
      onLongPress={onLongPress}
      onStartShouldSetResponder={claimResponder}
      hitSlop={isLarge ? LARGE_HIT_SLOP : undefined}
      {...(viewProps as any)}
    >
      <BlurView
        intensity={90}
        className={`rounded-full overflow-hidden ${buttonSize} flex items-center justify-center`}
      >
        {children}
      </BlurView>
    </Pressable>
  );
};
