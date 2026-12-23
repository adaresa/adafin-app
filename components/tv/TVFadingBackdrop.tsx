import { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet } from "react-native";
import { Image, prefetchServerImage } from "@/components/common/ServerImage";
import { TV_BACKDROP_CROSSFADE_MS } from "@/constants/TVSizes";

/** A picture that fills its parent; the next one fades in over it, and none fades it out. */
export function TVFadingBackdrop({
  url,
  basePath,
}: {
  url: string | null;
  basePath: string | undefined;
}) {
  // The layer is flipped when the fade starts: an image arriving mid-fade
  // then goes on the layer fading out, not the one fading in.
  const activeLayer = useRef<0 | 1>(0);
  const [urls, setUrls] = useState<[string | null, string | null]>([
    null,
    null,
  ]);
  const opacities = useRef<[Animated.Value, Animated.Value]>([
    new Animated.Value(0),
    new Animated.Value(0),
  ]).current;

  useEffect(() => {
    let isCancelled = false;
    const fade = (layer: 0 | 1, toValue: number) =>
      Animated.timing(opacities[layer], {
        toValue,
        duration: TV_BACKDROP_CROSSFADE_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });

    // An item with no image takes the previous item's backdrop away with
    // it, as jellyfin-web clears its backdrop.
    if (!url) {
      Animated.parallel([fade(0, 0), fade(1, 0)]).start(() => {
        if (!isCancelled) setUrls([null, null]);
      });
      return () => {
        isCancelled = true;
      };
    }

    const crossfade = async () => {
      // Disk only: a decoded backdrop is ~8MB, too much for the memory cache.
      try {
        await prefetchServerImage(url, basePath, "disk");
      } catch {
        // Crossfade anyway.
      }
      if (isCancelled) return;

      const incoming = activeLayer.current === 0 ? 1 : 0;
      setUrls(([first, second]) =>
        incoming === 0 ? [url, second] : [first, url],
      );
      // Let the image take the new URL first.
      await new Promise((resolve) => setTimeout(resolve, 50));
      if (isCancelled) return;

      const outgoing = activeLayer.current;
      activeLayer.current = incoming;
      Animated.parallel([fade(incoming, 1), fade(outgoing, 0)]).start();
    };
    void crossfade();

    return () => {
      isCancelled = true;
    };
  }, [url, basePath, opacities]);

  return (
    <>
      {([0, 1] as const).map((layer) => (
        <Animated.View
          key={layer}
          style={[StyleSheet.absoluteFill, { opacity: opacities[layer] }]}
        >
          {urls[layer] ? (
            <Image
              source={{ uri: urls[layer] }}
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              contentPosition='top'
            />
          ) : null}
        </Animated.View>
      ))}
    </>
  );
}
