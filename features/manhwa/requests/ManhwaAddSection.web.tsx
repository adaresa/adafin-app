import { useTranslation } from "react-i18next";
import { WebPosterGrid } from "@/features/search/WebPosterGrid";
import { WebSection } from "@/features/search/WebSection";
import css from "./ManhwaAddSection.module.css";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import { requestCard } from "./ManhwaSearchSections";
import { PILL_TONE } from "./state";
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
  const entries = new Map(
    rows.map((row) => {
      const card = requestCard(t, row.title, row.standing, row.cover);
      // The status is on the poster: under it, who made it.
      return [
        card.id,
        { ...row, card: { ...card, subtitle: row.detail || card.mediaLabel } },
      ] as const;
    }),
  );
  return (
    <WebSection
      title={t("adafin.manhwa_requests.add_title")}
      caption={t("adafin.manhwa_requests.add_caption")}
    >
      {rows.length > 0 ? (
        <WebPosterGrid
          cards={[...entries.values()].map(({ card }) => card)}
          onPress={(card) => {
            const entry = entries.get(card.id);
            if (entry) onOpen(entry.title);
          }}
          markOf={(card) => {
            const { standing, status } = entries.get(card.id) ?? {};
            return !standing || standing.state === "none"
              ? "add"
              : { state: PILL_TONE[standing.state], label: status ?? "" };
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
