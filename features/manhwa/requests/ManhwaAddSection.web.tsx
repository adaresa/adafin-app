import { useTranslation } from "react-i18next";
import { WebPosterGrid } from "@/features/search/WebPosterGrid";
import { WebSection } from "@/features/search/WebSection";
import css from "./ManhwaAddSection.module.css";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import { requestCard } from "./ManhwaSearchSections";
import { useManhwaAdd } from "./useManhwaAdd";

/** The catalogue's manhwa for the search text, as posters to request. */
export function ManhwaAddSection({
  query,
  onOpen,
}: {
  query: string;
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const { rows, message, progress } = useManhwaAdd(query);
  const byId = new Map(rows.map(({ title }) => [`request:${title.id}`, title]));
  return (
    <WebSection
      title={t("adafin.manhwa_requests.add_title")}
      caption={t("adafin.manhwa_requests.add_caption")}
    >
      {rows.length > 0 ? (
        <WebPosterGrid
          cards={rows.map(({ title, standing, cover, detail }) => {
            const card = requestCard(t, title, standing, cover);
            return {
              ...card,
              request: card.request && {
                ...card.request,
                detail: detail || card.mediaLabel,
              },
            };
          })}
          onPress={(card) => {
            const title = byId.get(card.id);
            if (title) onOpen(title);
          }}
        />
      ) : null}
      {message || progress.length > 0 ? (
        <p className={css.note} role='status'>
          {message ?? t("adafin.manhwa_requests.still_searching")}
        </p>
      ) : null}
    </WebSection>
  );
}
