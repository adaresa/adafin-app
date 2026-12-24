import { memo } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { WebLink } from "@/features/shell/WebLink";
import { useMarkAsPlayed } from "@/hooks/useMarkAsPlayed";
import { usePlayMedia } from "@/hooks/usePlayMedia";
import css from "./EpisodeRow.module.css";
import { type EpisodeRowProps, useEpisodeRow } from "./useEpisodeRow";

/** An episode in a browser: the picture plays it, the words open its page. */
export const EpisodeRow = memo(function EpisodeRow(props: EpisodeRowProps) {
  const { episode, unavailable, offline } = props;
  const { t } = useTranslation();
  const { unit, showMenu } = useEpisodeRow(props);
  const playMedia = usePlayMedia();
  const mark = useMarkAsPlayed([episode]);
  if (!unit?.route) return null;

  const played = unit.status === "finished";
  const fraction = unit.progress?.fraction ?? 0;
  const play = () =>
    void playMedia(
      {
        itemId: unit.id,
        offline,
        playbackPositionTicks: episode.UserData?.PlaybackPositionTicks ?? 0,
      },
      { item: episode },
    );
  const picture = (
    <>
      <CardImage image={unit.wide} placeholder={unit.rowTitle} />
      {fraction > 0 && fraction < 1 ? (
        <span className={css.track}>
          <span style={{ width: `${fraction * 100}%` }} />
        </span>
      ) : null}
    </>
  );
  // What is left says more than the whole length.
  const started = unit.status === "inProgress" && !unavailable;
  const line = [
    started ? undefined : unit.detail,
    played ? undefined : unit.statusLabel,
  ]
    .filter(Boolean)
    .join(" · ");
  const markLabel = t(
    played ? "item_card.mark_unplayed" : "item_card.mark_played",
  );

  return (
    <div className={`${css.row} ${unavailable ? css.unavailable : ""}`}>
      {unavailable ? (
        <div className={css.picture}>{picture}</div>
      ) : (
        <button
          type='button'
          className={css.picture}
          aria-label={`${t("adafin.detail.play")}, ${unit.accessibilityLabel}`}
          onClick={play}
        >
          {picture}
          <span className={css.play}>
            <TideIcon name='play' size={34} color={tide.text} />
          </span>
        </button>
      )}
      <WebLink
        href={unit.route}
        classes={css.words}
        aria-label={unit.accessibilityLabel}
      >
        <span className={css.name}>{unit.rowTitle}</span>
        {line ? <span className={css.line}>{line}</span> : null}
        {episode.Overview ? (
          <span className={css.overview}>{episode.Overview}</span>
        ) : null}
      </WebLink>
      <div className={css.actions}>
        <button
          type='button'
          className={css.action}
          aria-label={t("adafin.detail.more_options")}
          title={t("adafin.detail.more_options")}
          aria-haspopup='menu'
          onClick={() => void showMenu()}
        >
          <TideIcon name='more' size={24} color={tide.text} />
        </button>
        {unavailable ? null : (
          <button
            type='button'
            className={`${css.action} ${played ? css.kept : css.mark}`}
            aria-label={markLabel}
            aria-pressed={played}
            title={markLabel}
            onClick={() => void mark(!played)}
          >
            <TideIcon
              name={played ? "watchedFilled" : "watched"}
              size={24}
              color={played ? tide.accentText : tide.text}
            />
          </button>
        )}
      </div>
    </div>
  );
});
