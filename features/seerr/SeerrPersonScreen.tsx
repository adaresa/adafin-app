import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, layout } from "@/design/space";
import { DetailOverview } from "@/features/detail/DetailOverview";
import type { SeerrTitle } from "@/features/search/model";
import { seerrShelfCards, targetOf } from "@/features/search/resultRows";
import { TitleGrid } from "@/features/search/TitleGrid";
import { useRequestSheet } from "@/features/search/useRequestSheet";
import { seerrLocaleTag } from "@/features/seerr/dates";
import { birthLine } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPerson } from "@/features/seerr/useSeerrPerson";
import type { CardModel } from "@/utils/media/cardModel";

const PHOTO_SIZE = 128;
const PHOTO_SOURCE_SIZE = "w600_and_h600_bestv2";

/** Someone in films and shows: who they are, and their titles to request. */
export function SeerrPersonScreen({ personId }: { personId: string }) {
  const { t } = useTranslation();
  const { seerrApi, seerrRegion, seerrLocale } = useSeerr();
  const { details, roles, isLoading, failed, refetch } =
    useSeerrPerson(personId);
  const { open: openSheet, sheet } = useRequestSheet();
  const [refreshing, setRefreshing] = useState(false);
  const born = birthLine(t, details, seerrLocaleTag(seerrLocale, seerrRegion));
  const photo = details?.profilePath
    ? seerrApi?.imageProxy(details.profilePath, PHOTO_SOURCE_SIZE)
    : undefined;

  const { cards, byKey } = useMemo(
    () => seerrShelfCards(roles as unknown as SeerrTitle[], t, seerrApi, true),
    [roles, t, seerrApi],
  );
  const onPress = useCallback(
    (card: CardModel) => {
      const entry = byKey.get(card.id);
      if (entry) openSheet(targetOf(entry));
    },
    [byKey, openSheet],
  );
  const refresh = async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <TitleGrid
      name=''
      cards={cards}
      onPress={onPress}
      loading={isLoading}
      failedText={failed ? t("adafin.search.titles_failed") : undefined}
      empty={{ title: t("seerr.person_empty") }}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      chips={
        failed ? undefined : (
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
                {details?.name ?? " "}
              </TideText>
              {born ? (
                <TideText
                  variant='secondary'
                  color='text2'
                  style={styles.center}
                >
                  {born}
                </TideText>
              ) : null}
            </View>
            <DetailOverview text={details?.biography} />
            <TideText
              variant='sectionTitle'
              accessibilityRole='header'
              style={styles.heading}
            >
              {t("seerr.appearances")}
            </TideText>
          </View>
        )
      }
    >
      {sheet}
    </TitleGrid>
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
  center: { textAlign: "center", marginTop: 6 },
  heading: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow,
  },
});
