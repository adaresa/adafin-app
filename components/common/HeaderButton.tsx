/**
 * Header elements are platform bar button custom views that hug their content (and
 * on iOS 26 get a glass pill), so the element's own box sets the inset. No margins:
 * `HeaderButtonGroup` owns all spacing. A lone text button opts into the inset with
 * `variant="text"`, as bare letters against the glass edge read as a bug.
 */

import { Children, type PropsWithChildren } from "react";
import {
  Platform,
  type StyleProp,
  View,
  type ViewProps,
  type ViewStyle,
} from "react-native";
// The macOS Catalyst fix relies on LegacyPressable's native press handling.
import {
  LegacyPressable as Pressable,
  type LegacyPressableProps as PressableProps,
} from "react-native-gesture-handler";

/** Equal sizes line up across icon sets: icon fonts share an em square. */
export const HEADER_ICON_SIZE = 24;

/** End padding of a group and of a lone text button; on iOS 26 the pill hugs the content. */
const HEADER_INSET = 8;

/** UIKit's spacing between adjacent bar button items. */
const HEADER_BUTTON_GAP = 16;

/** Up to the 44pt minimum touch target. */
const HEADER_HIT_SLOP = 10;

/** Android renders the title inside the headerLeft view and screens clears the
 * Toolbar's inset, so the gap comes from JS. iOS needs nothing. */
const ANDROID_TITLE_GAP = 16;

export interface HeaderButtonProps extends Omit<PressableProps, "style"> {
  placement?: "left" | "right";
  /** `"text"` restores the end inset for a lone label button; a group's padding covers it otherwise. */
  variant?: "icon" | "text";
  /** No padding or margins here: they knock the button off the header grid. */
  style?: StyleProp<ViewStyle>;
}

export const HeaderButton: React.FC<PropsWithChildren<HeaderButtonProps>> = ({
  children,
  placement = "right",
  variant = "icon",
  style,
  ...props
}) => (
  <Pressable
    hitSlop={HEADER_HIT_SLOP}
    style={[
      {
        height: HEADER_ICON_SIZE,
        minWidth: HEADER_ICON_SIZE,
        alignItems: "center",
        justifyContent: "center",
        paddingHorizontal: variant === "text" ? HEADER_INSET : 0,
        marginRight:
          placement === "left" && Platform.OS === "android"
            ? ANDROID_TITLE_GAP
            : 0,
      },
      style,
    ]}
    {...props}
  >
    {children}
  </Pressable>
);

/**
 * Owns all header button spacing: the gap and the iOS 26 pill's end padding, which
 * drops when only one child renders. `Children.toArray` counts a fragment as one,
 * so keep buttons as direct children.
 */
export const HeaderButtonGroup: React.FC<PropsWithChildren<ViewProps>> = ({
  children,
  style,
  ...props
}) => {
  const isAlone = Children.toArray(children).length < 2;

  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: HEADER_BUTTON_GAP,
          paddingHorizontal: isAlone ? 0 : HEADER_INSET,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
};
