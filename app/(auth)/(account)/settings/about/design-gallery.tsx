import { Redirect, Stack } from "expo-router";

/**
 * Adafin: Tide's component gallery (adafin/design/gallery/), development
 * builds only. A release build never loads the screen's module.
 */
export default function DesignGalleryRoute() {
  if (!__DEV__) return <Redirect href='/' />;
  const { DesignGalleryScreen } =
    require("@/adafin/design/gallery/DesignGalleryScreen") as typeof import("@/adafin/design/gallery/DesignGalleryScreen");
  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <DesignGalleryScreen />
    </>
  );
}
