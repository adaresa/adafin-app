import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { CardImage } from "@/design/components/CardImage";
import { WebStrip } from "@/features/home/WebStrip";
import { WebLink } from "@/features/shell/WebLink";
import useRouter from "@/hooks/useAppRouter";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { apiAtom } from "@/utils/atoms/api";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import css from "./SeasonEpisodesCarousel.module.css";
import { useSiblingEpisodes } from "./useSiblingEpisodes";

const CARD_WIDTH = 280;

/** The season an episode is in, in a browser: a strip that opens on the episode, which is marked. */
export function SeasonEpisodesCarousel({
  item,
}: {
  item?: BaseItemDto | null;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const router = useRouter();
  const { availabilityLabel } = useEpisodeAirLabels();
  const { data: episodes } = useSiblingEpisodes(item);
  if (!episodes) return <div className={css.pending} aria-hidden />;

  const units = episodes.flatMap((episode) => {
    const unit = unitFromJellyfin(episode, { api, t, wideWidth: CARD_WIDTH });
    return unit ? [{ unit, unavailable: availabilityLabel(episode) }] : [];
  });
  return (
    <WebStrip
      // One strip per season: another season starts at its own episode.
      key={item?.SeasonId}
      count={units.length}
      start={units.findIndex(({ unit }) => unit.id === item?.Id)}
    >
      {units.map(({ unit, unavailable }) => {
        const current = unit.id === item?.Id;
        const fraction = unit.progress?.fraction ?? 0;
        return (
          <WebLink
            key={unit.id}
            href={{ pathname: "/items/page", params: { id: unit.id } }}
            // Swaps the episode the page shows rather than opening another.
            onPress={() => router.setParams({ id: unit.id })}
            classes={`${css.card} ${current ? css.current : ""}`}
            style={{ width: CARD_WIDTH }}
            aria-current={current ? "true" : undefined}
            aria-label={[unit.accessibilityLabel, unavailable]
              .filter(Boolean)
              .join(", ")}
          >
            <span className={css.picture}>
              <CardImage image={unit.wide} placeholder={unit.rowTitle} />
              {fraction > 0 && fraction < 1 ? (
                <span className={css.track}>
                  <span style={{ width: `${fraction * 100}%` }} />
                </span>
              ) : null}
            </span>
            <span className={css.name}>{unit.rowTitle}</span>
            <span className={css.line}>
              {unavailable ??
                [
                  unit.status === "inProgress" ? undefined : unit.detail,
                  unit.statusLabel,
                ]
                  .filter(Boolean)
                  .join(" · ")}
            </span>
          </WebLink>
        );
      })}
    </WebStrip>
  );
}
