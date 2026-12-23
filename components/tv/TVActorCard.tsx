import type { BaseItemPerson } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { forwardRef } from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { scaleSize } from "@/utils/scaleSize";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

const PHOTO = scaleSize(180);

export interface TVActorCardProps {
  person: Pick<BaseItemPerson, "Id" | "Name" | "Role" | "PrimaryImageTag">;
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
}

/** Someone in the title: their photo in a circle, their name, and who they play. */
export const TVActorCard = forwardRef<ViewInstance, TVActorCardProps>(
  function TVActorCard({ person, onPress, hasTVPreferredFocus }, ref) {
    const { focused, handleFocus, handleBlur, animatedStyle } =
      useTVFocusAnimation();
    const api = useAtomValue(apiAtom);
    const imageUrl = getItemImageUrl(api, person, "primary", {
      width: PHOTO,
      height: PHOTO,
    });

    return (
      <Pressable
        ref={ref}
        onPress={onPress}
        onFocus={handleFocus}
        onBlur={handleBlur}
        hasTVPreferredFocus={hasTVPreferredFocus}
        accessibilityRole='button'
        accessibilityLabel={[person.Name, person.Role]
          .filter(Boolean)
          .join(", ")}
        style={styles.card}
      >
        <Animated.View style={animatedStyle}>
          <View style={styles.photo}>
            {imageUrl ? (
              <Image
                source={{ uri: imageUrl }}
                style={StyleSheet.absoluteFill}
                contentFit='cover'
              />
            ) : (
              <TideIcon name='person' size={scaleSize(64)} color={tide.text3} />
            )}
            <View style={[styles.edge, focused && styles.focusedEdge]} />
          </View>
        </Animated.View>
        <TVText variant='caption' numberOfLines={2} style={styles.name}>
          {person.Name}
        </TVText>
        {person.Role ? (
          <TVText
            variant='caption'
            color='text2'
            numberOfLines={2}
            style={styles.centred}
          >
            {person.Role}
          </TVText>
        ) : null}
      </Pressable>
    );
  },
);

const styles = StyleSheet.create({
  card: { width: scaleSize(212), alignItems: "center" },
  photo: {
    width: PHOTO,
    height: PHOTO,
    borderRadius: radii.capsule,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  edge: {
    ...StyleSheet.absoluteFill,
    borderRadius: radii.capsule,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tide.imageEdge,
  },
  focusedEdge: { borderWidth: scaleSize(5), borderColor: tide.text },
  name: { marginTop: scaleSize(16), textAlign: "center", fontWeight: "600" },
  centred: { textAlign: "center" },
});
