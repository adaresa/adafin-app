import { Redirect, Stack } from "expo-router";

/**
 * Adafin: Tide's component gallery (design/gallery/), development
 * builds only. A release build never loads the screen's module.
 */
export default function DesignGalleryRoute() {
  if (!__DEV__) return <Redirect href='/' />;
  const { DesignGalleryScreen } =
    require("@/design/gallery/DesignGalleryScreen") as typeof import("@/design/gallery/DesignGalleryScreen");
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <DesignGalleryScreen />
    </>
  );
}
