import { useTranslation } from "react-i18next";
import { WebSection } from "@/features/search/WebSection";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import css from "./DetailFacts.module.css";
import { useDetailFacts } from "./useDetailFacts";

/** What else is known about a title, side by side in a browser. */
export default function DetailFacts({
  details,
}: {
  details?: MovieDetails | TvDetails;
}) {
  const { t } = useTranslation();
  const rows = useDetailFacts(details);
  if (rows.length === 0) return null;
  return (
    <WebSection title={t("seerr.details")}>
      <dl className={css.facts}>
        {rows.map((row) => (
          <div key={row.title}>
            <dt>{row.title}</dt>
            {row.lines.map(({ text }) => (
              <dd key={text}>{text}</dd>
            ))}
          </div>
        ))}
      </dl>
    </WebSection>
  );
}
