import type { ComponentProps } from "react";
import { Platform } from "react-native";

// ExpoUI does not exist in tvOS builds, and requiring it at load crashes the route tree.
const { Menu } = Platform.isTV
  ? ({} as typeof import("@expo/ui/swift-ui"))
  : require("@expo/ui/swift-ui");

// UIMenu orders items by distance to the anchor, so a menu that opens upward lists them backwards.
const fixedOrder =
  Platform.OS === "ios" && !Platform.isTV
    ? [require("@expo/ui/swift-ui/modifiers").menuOrder("fixed")]
    : [];

type MenuProps = ComponentProps<typeof import("@expo/ui/swift-ui").Menu>;

/** Every SwiftUI menu goes through this, so items keep the order given. */
export const FixedOrderMenu = ({ modifiers, ...props }: MenuProps) => (
  <Menu {...props} modifiers={[...fixedOrder, ...(modifiers ?? [])]} />
);
