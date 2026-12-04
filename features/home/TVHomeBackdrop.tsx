import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { LinearGradient } from "expo-linear-gradient";
import { useAtomValue } from "jotai";
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Animated, Easing, useWindowDimensions, View } from "react-native";
import { Image, prefetchServerImage } from "@/components/common/ServerImage";
import {
  TV_BACKDROP_CROSSFADE_MS,
  TV_BACKDROP_DEBOUNCE_MS,
} from "@/constants/TVSizes";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

export interface TVHomeBackdropRef {
  handleItemFocus: (item: BaseItemDto) => void;
}

// Owns the focused item so focus changes do not re-render the Home tree.
export const TVHomeBackdrop = React.memo(
  forwardRef<TVHomeBackdropRef>((_props, ref) => {
    const api = useAtomValue(apiAtom);
    const { width: windowWidth, height: windowHeight } = useWindowDimensions();

    const [focusedItem, setFocusedItem] = useState<BaseItemDto | null>(null);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleItemFocus = useCallback((item: BaseItemDto) => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        setFocusedItem(item);
      }, TV_BACKDROP_DEBOUNCE_MS);
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        handleItemFocus,
      }),
      [handleItemFocus],
    );

    useEffect(() => {
      return () => {
        if (debounceTimerRef.current) {
          clearTimeout(debounceTimerRef.current);
        }
      };
    }, []);

    const backdropUrl = useMemo(() => {
      if (!focusedItem) return null;
      return getItemImageUrl(api, focusedItem, "backdrop", {
        width: windowWidth,
        height: windowHeight,
      });
    }, [api, focusedItem, windowWidth, windowHeight]);

    // The layer is flipped when the fade starts: an image arriving mid-fade
    // then goes on the layer fading out, not the one fading in.
    const activeLayer = useRef<0 | 1>(0);
    const [layer0Url, setLayer0Url] = useState<string | null>(null);
    const [layer1Url, setLayer1Url] = useState<string | null>(null);
    const layer0Opacity = useRef(new Animated.Value(0)).current;
    const layer1Opacity = useRef(new Animated.Value(0)).current;

    useEffect(() => {
      let isCancelled = false;

      // An item with no image takes the previous item's backdrop away with
      // it, as jellyfin-web clears its backdrop.
      if (!backdropUrl) {
        Animated.parallel([
          Animated.timing(layer0Opacity, {
            toValue: 0,
            duration: TV_BACKDROP_CROSSFADE_MS,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(layer1Opacity, {
            toValue: 0,
            duration: TV_BACKDROP_CROSSFADE_MS,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start(() => {
          if (isCancelled) return;
          setLayer0Url(null);
          setLayer1Url(null);
        });
        return () => {
          isCancelled = true;
        };
      }

      const performCrossfade = async () => {
        // Disk only: a decoded backdrop is ~8MB, too much for the memory cache.
        try {
          await prefetchServerImage(backdropUrl, api?.basePath, "disk");
        } catch {
          // Crossfade anyway.
        }

        if (isCancelled) return;

        const incomingLayer = activeLayer.current === 0 ? 1 : 0;
        const incomingOpacity =
          incomingLayer === 0 ? layer0Opacity : layer1Opacity;
        const outgoingOpacity =
          incomingLayer === 0 ? layer1Opacity : layer0Opacity;

        if (incomingLayer === 0) {
          setLayer0Url(backdropUrl);
        } else {
          setLayer1Url(backdropUrl);
        }

        // Let the image take the new URL first.
        await new Promise((resolve) => setTimeout(resolve, 50));

        if (isCancelled) return;

        activeLayer.current = incomingLayer;
        Animated.parallel([
          Animated.timing(incomingOpacity, {
            toValue: 1,
            duration: TV_BACKDROP_CROSSFADE_MS,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(outgoingOpacity, {
            toValue: 0,
            duration: TV_BACKDROP_CROSSFADE_MS,
            easing: Easing.inOut(Easing.quad),
            useNativeDriver: true,
          }),
        ]).start();
      };

      performCrossfade();

      return () => {
        isCancelled = true;
      };
    }, [backdropUrl, api?.basePath]);

    return (
      <View
        pointerEvents='none'
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
        }}
      >
        <Animated.View
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            opacity: layer0Opacity,
          }}
        >
          {layer0Url && (
            <Image
              source={{ uri: layer0Url }}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
            />
          )}
        </Animated.View>
        <Animated.View
          style={{
            position: "absolute",
            width: "100%",
            height: "100%",
            opacity: layer1Opacity,
          }}
        >
          {layer1Url && (
            <Image
              source={{ uri: layer1Url }}
              style={{ width: "100%", height: "100%" }}
              contentFit='cover'
            />
          )}
        </Animated.View>
        {/* Gradient overlays for readability */}
        <LinearGradient
          colors={["rgba(0,0,0,0.3)", "rgba(0,0,0,0.7)", "rgba(0,0,0,0.95)"]}
          locations={[0, 0.4, 1]}
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: "100%",
          }}
        />
      </View>
    );
  }),
);
