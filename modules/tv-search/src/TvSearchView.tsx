import { requireNativeView } from "expo";
import * as React from "react";
import type { View } from "react-native";
import { Platform } from "react-native";

import type { TvSearchViewProps } from "./TvSearchView.types";

// Apple only: requireNativeView at module scope would crash the import on Android.
const NativeView: React.ComponentType<
  TvSearchViewProps & React.RefAttributes<View>
> =
  Platform.OS === "ios"
    ? requireNativeView("TvSearchModule")
    : ((() => null) as any);

/** The ref reaches the native view, for a `TVFocusGuideView` `destinations` target. */
const TvSearchView = React.forwardRef<View, TvSearchViewProps>((props, ref) => {
  return <NativeView ref={ref} {...props} />;
});

TvSearchView.displayName = "TvSearchView";

export default TvSearchView;
