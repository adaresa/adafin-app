import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { canRequest, canRequestAnything } from "@/features/seerr/requests";
import { useSeerr } from "@/features/seerr/useSeerr";
import { fromSeerr, seerrKey } from "@/utils/media/fromSeerr";
import type { SeerrTitle } from "./model";
import { titleRequestState } from "./requestStatus";
import { type PosterMark, WebPosterGrid } from "./WebPosterGrid";
import { WebSection } from "./WebSection";

/** What matches but isn't in the library, as posters: a plus on what can be requested, or its status. */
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
  const permissions = seerrUser?.permissions ?? 0;
  const entries = useMemo(
    () =>
      new Map(
        titles.map((title) => {
          const state = titleRequestState(title.mediaInfo);
          const mark: PosterMark | undefined =
            state !== "none"
              ? { state, label: t(`adafin.search.status.${state}`) }
              : canRequest(title, permissions)
                ? "add"
                : undefined;
          const card = fromSeerr(title, { t, api: seerrApi });
          if (mark && mark !== "add") {
            card.accessibilityLabel += `, ${mark.label}`;
          }
          return [seerrKey(title), { title, mark, card }] as const;
        }),
      ),
    [titles, t, seerrApi, permissions],
  );
  if (titles.length === 0) return null;
  return (
    <WebSection
      title={t("adafin.search.not_in_library")}
      caption={
        canRequestAnything(permissions)
          ? t("adafin.search.add_caption")
          : undefined
      }
    >
      <WebPosterGrid
        cards={[...entries.values()].map(({ card }) => card)}
        onPress={(card) => {
          const entry = entries.get(card.id);
          if (entry) onOpen(entry.title);
        }}
        markOf={(card) => entries.get(card.id)?.mark}
      />
    </WebSection>
  );
}
