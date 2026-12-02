import { useNavigation } from "expo-router";
import { type ReactNode, useLayoutEffect } from "react";
import { HeaderGradient } from "@/components/common/HeaderGradient";

/**
 * The template's navigation bar: transparent over the hero on both
 * platforms (the stack's own options make it transparent on iOS only), with
 * `HeaderGradient`'s scrim so the back button keeps its contrast as the page
 * scrolls under it. `headerRight` sets the page's own buttons (Cast, SyncPlay);
 * left out, the buttons stay as they are.
 */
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
