import { memo } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";
import { useRememberedFocus } from "./hooks/useRememberedFocus";
import { useTVFocusAnimation } from "./hooks/useTVFocusAnimation";
import { TVText } from "./TVText";

export const TV_PERSON_PHOTO = scaleSize(180);

export interface TVPersonCardProps {
  name: string;
  /** Who they play. */
  role?: string | null;
  imageUrl?: string | null;
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
}

/** Someone in a title: their photo in a circle, their name, and who they play. */
export const TVPersonCard = memo(function TVPersonCard({
  name,
  role,
  imageUrl,
  onPress,
  hasTVPreferredFocus,
}: TVPersonCardProps) {
  const { setView, reportFocus } = useRememberedFocus();
  const { focused, handleFocus, handleBlur, animatedStyle } =
    useTVFocusAnimation({ onFocus: reportFocus });

  return (
    <Pressable
      ref={setView}
      onPress={onPress}
      onFocus={handleFocus}
      onBlur={handleBlur}
      hasTVPreferredFocus={hasTVPreferredFocus}
      accessibilityRole='button'
      accessibilityLabel={[name, role].filter(Boolean).join(", ")}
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
        {name}
      </TVText>
      {role ? (
        <TVText
          variant='caption'
          color='text2'
          numberOfLines={2}
          style={styles.centred}
        >
          {role}
        </TVText>
      ) : null}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { width: scaleSize(212), alignItems: "center" },
  photo: {
    width: TV_PERSON_PHOTO,
    height: TV_PERSON_PHOTO,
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
