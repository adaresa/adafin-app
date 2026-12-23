import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { LinearGradient } from "expo-linear-gradient";
import { useAtomValue } from "jotai";
import {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { TVFadingBackdrop } from "@/components/tv/TVFadingBackdrop";
import { TV_BACKDROP_DEBOUNCE_MS } from "@/constants/TVSizes";
import { tide, withAlpha } from "@/design/colors";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

export interface TVHomeBackdropRef {
  handleItemFocus: (item: BaseItemDto) => void;
}

// Owns the focused item so focus changes do not re-render the Home tree.
export const TVHomeBackdrop = memo(
  forwardRef<TVHomeBackdropRef>((_props, ref) => {
    const api = useAtomValue(apiAtom);
    const { width, height } = useWindowDimensions();

    const [focusedItem, setFocusedItem] = useState<BaseItemDto | null>(null);
    const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    const handleItemFocus = useCallback((item: BaseItemDto) => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = setTimeout(() => {
        setFocusedItem(item);
      }, TV_BACKDROP_DEBOUNCE_MS);
    }, []);

    useImperativeHandle(ref, () => ({ handleItemFocus }), [handleItemFocus]);

    useEffect(() => {
      return () => {
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      };
    }, []);

    const url = useMemo(
      () =>
        focusedItem
          ? getItemImageUrl(api, focusedItem, "backdrop", { width, height })
          : null,
      [api, focusedItem, width, height],
    );

    return (
      <View pointerEvents='none' style={StyleSheet.absoluteFill}>
        <TVFadingBackdrop url={url ?? null} basePath={api?.basePath} />
        <LinearGradient
          colors={[
            withAlpha(tide.bg, 0.3),
            withAlpha(tide.bg, 0.7),
            withAlpha(tide.bg, 0.95),
          ]}
          locations={[0, 0.4, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>
    );
  }),
);
