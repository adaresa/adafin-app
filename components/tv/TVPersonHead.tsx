import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";
import { TV_PERSON_PHOTO } from "./TVPersonCard";
import { TVText } from "./TVText";

const BIOGRAPHY_LINES = 4;

/** Who a person's page is about. */
export const TVPersonHead: FC<{
  name?: string | null;
  photo?: string | null;
  /** When and where they were born. */
  born?: string;
  biography?: string | null;
}> = ({ name, photo, born, biography }) => (
  <View style={styles.head}>
    <View style={styles.photo}>
      {photo ? (
        <Image
          source={{ uri: photo }}
          cachePolicy='memory-disk'
          contentFit='cover'
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <TideIcon name='person' size={scaleSize(72)} color={tide.text3} />
      )}
    </View>
    <View style={styles.text}>
      <TVText variant='title' accessibilityRole='header'>
        {name}
      </TVText>
      {born ? (
        <TVText variant='caption' color='text2'>
          {born}
        </TVText>
      ) : null}
      {biography ? (
        <TVText
          variant='caption'
          color='textBody'
          numberOfLines={BIOGRAPHY_LINES}
        >
          {biography}
        </TVText>
      ) : null}
    </View>
  </View>
);

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: scaleSize(48) },
  photo: {
    width: TV_PERSON_PHOTO,
    height: TV_PERSON_PHOTO,
    borderRadius: TV_PERSON_PHOTO / 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  text: { flex: 1, maxWidth: scaleSize(1200), gap: scaleSize(10) },
});
