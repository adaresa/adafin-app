import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout } from "@/design/space";
import { DetailOverview } from "@/features/detail/DetailOverview";

const PHOTO_SIZE = 128;

export interface PersonIdentityProps {
  photo?: string;
  name?: string;
  /** When and where they were born. */
  born?: string;
  biography?: string | null;
}

/** Who someone is: their photo, name and life in short, over their titles. */
export function PersonIdentity({
  photo,
  name,
  born,
  biography,
}: PersonIdentityProps) {
  const { t } = useTranslation();
  return (
    <View>
      <View style={styles.identity}>
        <View style={styles.photo}>
          {photo ? (
            <Image
              source={{ uri: photo }}
              style={StyleSheet.absoluteFill}
              contentFit='cover'
              cachePolicy='memory-disk'
              accessibilityElementsHidden
              importantForAccessibility='no-hide-descendants'
            />
          ) : (
            <TideIcon name='person' size={44} color={tide.text3} />
          )}
        </View>
        <TideText
          variant='detailTitle'
          accessibilityRole='header'
          style={styles.name}
        >
          {name ?? " "}
        </TideText>
        {born ? (
          <TideText variant='secondary' color='text2' style={styles.center}>
            {born}
          </TideText>
        ) : null}
      </View>
      <DetailOverview text={biography} />
      <TideText
        variant='sectionTitle'
        accessibilityRole='header'
        style={styles.heading}
      >
        {t("seerr.appearances")}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  identity: {
    alignItems: "center",
    paddingHorizontal: layout.screenMargin,
    paddingTop: 12,
  },
  photo: {
    width: PHOTO_SIZE,
    height: PHOTO_SIZE,
    borderRadius: PHOTO_SIZE / 2,
    borderWidth: hairline.width,
    borderColor: tide.imageEdge,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface,
  },
  name: { marginTop: 16, textAlign: "center" },
  heading: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow,
  },
  center: { textAlign: "center", marginTop: 6 },
});
