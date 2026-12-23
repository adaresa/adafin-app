import type React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TV_PERSON_PHOTO } from "@/components/tv/TVPersonCard";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { TVText } from "@/components/tv/TVText";
import { SEERR_TV_PERSON_ROLES_STEP } from "@/constants/Seerr";
import { tide } from "@/design/colors";
import { seerrLocaleTag } from "@/features/seerr/dates";
import { birthLine, roleKey } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPerson } from "@/features/seerr/useSeerrPerson";
import useRouter from "@/hooks/useAppRouter";
import { scaleSize } from "@/utils/scaleSize";

const BIOGRAPHY_LINES = 4;

export const TVSeerrPersonPage: React.FC<{ personId: string }> = ({
  personId,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { seerrApi, seerrRegion: region, seerrLocale: locale } = useSeerr();
  const { details, roles } = useSeerrPerson(personId);
  const born = birthLine(t, details, seerrLocaleTag(locale, region));
  // Every poster of a TV grid is mounted, so roles come a step at a time.
  const [shown, setShown] = useState(SEERR_TV_PERSON_ROLES_STEP);

  return (
    <TVPage
      onEndReached={
        shown < roles.length
          ? () => setShown((count) => count + SEERR_TV_PERSON_ROLES_STEP)
          : undefined
      }
    >
      <View style={styles.head}>
        <Image
          source={
            details?.profilePath
              ? {
                  uri: seerrApi?.imageProxy(
                    details.profilePath,
                    "w600_and_h600_bestv2",
                  ),
                }
              : null
          }
          cachePolicy='memory-disk'
          contentFit='cover'
          style={styles.photo}
        />
        <View style={styles.text}>
          <TVText variant='title' accessibilityRole='header'>
            {details?.name}
          </TVText>
          {born ? (
            <TVText variant='caption' color='text2'>
              {born}
            </TVText>
          ) : null}
          {details?.biography ? (
            <TVText
              variant='caption'
              color='textBody'
              numberOfLines={BIOGRAPHY_LINES}
            >
              {details.biography}
            </TVText>
          ) : null}
        </View>
      </View>
      {roles.length > 0 ? (
        <View>
          <TVSectionTitle>{t("seerr.appearances")}</TVSectionTitle>
          <TVGrid>
            {roles.slice(0, shown).map((role, index) => (
              <TVSeerrPosterCard
                key={roleKey(role)}
                item={role}
                mixed
                hasTVPreferredFocus={index === 0}
                onPress={() =>
                  router.push({
                    pathname: "/(auth)/(tabs)/(search)/seerr/page",
                    params: { id: String(role.id), mediaType: role.mediaType },
                  })
                }
              />
            ))}
          </TVGrid>
        </View>
      ) : null}
    </TVPage>
  );
};

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: scaleSize(48) },
  photo: {
    width: TV_PERSON_PHOTO,
    height: TV_PERSON_PHOTO,
    borderRadius: TV_PERSON_PHOTO / 2,
    backgroundColor: tide.surface2,
  },
  text: { flex: 1, maxWidth: scaleSize(1200), gap: scaleSize(10) },
});
