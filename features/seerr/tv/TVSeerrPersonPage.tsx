import type React from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { TVGrid, TVPage, useTVGridCards } from "@/components/tv/TVPage";
import { TVPersonHead } from "@/components/tv/TVPersonHead";
import { TVSectionTitle } from "@/components/tv/TVSectionTitle";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { SEERR_TV_PERSON_ROLES_STEP } from "@/constants/Seerr";
import { seerrLocaleTag } from "@/features/seerr/dates";
import { birthLine, roleKey } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useSeerrPerson } from "@/features/seerr/useSeerrPerson";
import useRouter from "@/hooks/useAppRouter";

export const TVSeerrPersonPage: React.FC<{ personId: string }> = ({
  personId,
}) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { columns, width } = useTVGridCards();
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
      <TVPersonHead
        name={details?.name}
        photo={
          details?.profilePath
            ? seerrApi?.imageProxy(details.profilePath, "w600_and_h600_bestv2")
            : undefined
        }
        born={born}
        biography={details?.biography}
      />
      {roles.length > 0 ? (
        <View>
          <TVSectionTitle>{t("seerr.appearances")}</TVSectionTitle>
          <TVGrid columns={columns}>
            {roles.slice(0, shown).map((role, index) => (
              <TVSeerrPosterCard
                width={width}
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
