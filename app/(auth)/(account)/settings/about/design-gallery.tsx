import { Redirect, Stack } from "expo-router";

/** Tide's component gallery, development builds only. */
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
