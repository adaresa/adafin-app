import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { TVPersonCard } from "@/components/tv/TVPersonCard";
import { TVSeerrPosterCard } from "@/components/tv/TVSeerrPosterCard";
import { TVSeerrRow } from "@/features/seerr/discover/TVSeerrRow";
import type { PersonResult } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import type { SeerrTitle } from "./model";

/**
 * What Seerr found beside the library's own. None asks for the focus: it would
 * take it from the search field on every keystroke.
 */
export const TVSeerrSearchResults: FC<{
  titles: SeerrTitle[];
  persons: PersonResult[];
  onTitlePress: (item: SeerrTitle) => void;
  onPersonPress: (item: PersonResult) => void;
}> = ({ titles, persons, onTitlePress, onPersonPress }) => {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  return (
    <>
      {titles.length > 0 ? (
        <TVSeerrRow
          title={t("adafin.search.not_in_library")}
          data={titles}
          // A film and a show can share an id.
          keyExtractor={(item) => `${item.mediaType}:${item.id}`}
          renderItem={(item) => (
            <TVSeerrPosterCard
              item={item}
              mixed
              dated
              onPress={() => onTitlePress(item)}
            />
          )}
        />
      ) : null}
      {persons.length > 0 ? (
        <TVSeerrRow
          title={t("search.actors")}
          data={persons}
          keyExtractor={(item) => String(item.id)}
          renderItem={(item) => (
            <TVPersonCard
              name={item.name}
              imageUrl={
                item.profilePath
                  ? seerrApi?.imageProxy(item.profilePath, "w185")
                  : undefined
              }
              onPress={() => onPersonPress(item)}
            />
          )}
        />
      ) : null}
    </>
  );
};
