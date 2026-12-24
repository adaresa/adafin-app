import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { canRequestAnything } from "@/features/seerr/requests";
import { useSeerr } from "@/features/seerr/useSeerr";
import type { SeerrTitle } from "./model";
import { seerrShelfCards } from "./resultRows";
import { WebPosterGrid } from "./WebPosterGrid";
import { WebSection } from "./WebSection";

/** What matches but isn't in the library, as posters to request. */
export function AddTitlesSection({
  titles,
  onOpen,
}: {
  titles: readonly SeerrTitle[];
  first: boolean;
  onOpen: (title: SeerrTitle) => void;
}) {
  const { t } = useTranslation();
  const { seerrApi, seerrUser } = useSeerr();
  const { cards, byKey } = useMemo(
    () => seerrShelfCards([...titles], t, seerrApi, true),
    [titles, t, seerrApi],
  );
  if (titles.length === 0) return null;
  return (
    <WebSection
      title={t("adafin.search.not_in_library")}
      caption={
        canRequestAnything(seerrUser?.permissions ?? 0)
          ? t("adafin.search.add_caption")
          : undefined
      }
    >
      <WebPosterGrid
        cards={cards}
        onPress={(card) => {
          const title = byKey.get(card.id);
          if (title) onOpen(title);
        }}
      />
    </WebSection>
  );
}
