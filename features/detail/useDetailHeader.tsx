import { useNavigation } from "expo-router";
import { type ReactNode, useLayoutEffect } from "react";
import { HeaderGradient } from "@/components/common/HeaderGradient";

// Transparent over the hero on both platforms (the stack's own options do iOS only),
// with HeaderGradient's scrim. Without `headerRight` the buttons stay as they are.
export function useDetailHeader(headerRight?: () => ReactNode) {
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      title: "",
      headerTransparent: true,
      headerShadowVisible: false,
      headerStyle: { backgroundColor: "transparent" },
      headerBackground: () => <HeaderGradient />,
      ...(headerRight ? { headerRight } : null),
    });
  }, [navigation, headerRight]);
}
