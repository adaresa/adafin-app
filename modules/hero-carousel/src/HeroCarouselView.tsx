import { requireNativeView, requireOptionalNativeModule } from "expo";
import * as React from "react";
import { Platform } from "react-native";

import type { HeroCarouselViewProps } from "./HeroCarousel.types";

// One JSON string prop: a typed prop that fails to convert is dropped silently
// by `try? prop.set(...)` and the view renders empty.
type NativeProps = {
  payload: string;
  onItemPress?: HeroCarouselViewProps["onItemPress"];
  onFilterToggle?: HeroCarouselViewProps["onFilterToggle"];
  style?: HeroCarouselViewProps["style"];
};

// Phones and tablets only: the TV home has its own hero.
let NativeHeroCarouselView: React.ComponentType<NativeProps> | null = null;

if (!Platform.isTV && requireOptionalNativeModule("HeroCarousel")) {
  try {
    NativeHeroCarouselView = requireNativeView<NativeProps>("HeroCarousel");
  } catch {
    // View manager missing despite the module being registered.
  }
}

/** Renders nothing where the native view is missing. */
const HeroCarouselView: React.FC<HeroCarouselViewProps> = ({
  items,
  imageHeaders,
  filterSections,
  filterLabel,
  maxFontScale,
  onItemPress,
  onFilterToggle,
  style,
}) => {
  const payload = React.useMemo(
    () =>
      JSON.stringify({
        items,
        imageHeaders: imageHeaders ?? {},
        filterSections: filterSections ?? [],
        filterLabel: filterLabel ?? "",
        maxFontScale: maxFontScale ?? null,
      }),
    [items, imageHeaders, filterSections, filterLabel, maxFontScale],
  );
  if (!NativeHeroCarouselView) {
    return null;
  }
  return (
    <NativeHeroCarouselView
      payload={payload}
      onItemPress={onItemPress}
      onFilterToggle={onFilterToggle}
      style={style}
    />
  );
};

export const isHeroCarouselAvailable = () => NativeHeroCarouselView != null;

export default HeroCarouselView;
