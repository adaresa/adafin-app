import { useCallback, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import type { SeerrTitle } from "@/features/search/model";
import { seerrShelfCards, targetOf } from "@/features/search/resultRows";
import { TitleGrid } from "@/features/search/TitleGrid";
import { useRequestSheet } from "@/features/search/useRequestSheet";
import { seerrLocaleTag } from "@/features/seerr/dates";
import { PersonIdentity } from "@/features/seerr/PersonIdentity";
import { birthLine } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPerson } from "@/features/seerr/useSeerrPerson";
import type { CardModel } from "@/utils/media/cardModel";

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
      failedText={failed ? t("seerr.person_failed") : undefined}
      empty={{ title: t("seerr.person_empty") }}
      refreshing={refreshing}
      onRefresh={() => void refresh()}
      chips={
        failed ? undefined : (
          <View>
            <PersonIdentity
              photo={photo}
              name={details?.name}
              born={born}
              biography={details?.biography}
            />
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
  heading: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: layout.sectionGapAbove,
    paddingBottom: layout.sectionGapBelow,
  },
});
