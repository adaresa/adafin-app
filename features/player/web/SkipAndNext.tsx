import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { NEXT_EPISODE_COUNTDOWN_MS } from "@/constants/Playback";
import { CardImage } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { apiAtom } from "@/utils/atoms/api";
import { episodePosition } from "@/utils/media/format";
import { fromJellyfin } from "@/utils/media/fromJellyfin";
import { keepFocus } from "./PlayerButton";
import css from "./SkipAndNext.module.css";

export function SkipButton({
  label,
  onSkip,
}: {
  label: string;
  onSkip: () => void;
}) {
  return (
    <button
      type='button'
      className={css.skip}
      onMouseDown={keepFocus}
      onClick={onSkip}
    >
      {label}
      <TideIcon name='nextItem' size={20} />
    </button>
  );
}

/** What comes after this one, with the time left to say no. */
export function NextCard({
  item,
  counting,
  remainingMs,
  onPlay,
  onDecline,
}: {
  item: BaseItemDto;
  /** It plays by itself at the end. */
  counting: boolean;
  remainingMs: number;
  onPlay: () => void;
  onDecline: () => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const card = useMemo(
    () => fromJellyfin(item, { api, t, wideWidth: 160 }),
    [item, api, t],
  );
  const episode = item.Type === "Episode";
  const heading = t(episode ? "player.next_episode" : "player.up_next");
  const title = [
    episode
      ? episodePosition(t, item.ParentIndexNumber, item.IndexNumber)
      : undefined,
    item.Name,
  ]
    .filter(Boolean)
    .join(" · ");
  const passed = counting
    ? Math.min(1, Math.max(0, 1 - remainingMs / NEXT_EPISODE_COUNTDOWN_MS))
    : 0;
  return (
    <div className={css.card}>
      <button
        type='button'
        className={css.next}
        aria-label={`${heading}, ${title}`}
        onMouseDown={keepFocus}
        onClick={onPlay}
      >
        {card ? (
          <span className={css.thumb}>
            <CardImage image={card.wide} />
            <span className={css.play}>
              <TideIcon name='play' size={26} />
            </span>
          </span>
        ) : null}
        <span className={css.words}>
          <span className={css.heading}>{heading}</span>
          <strong>{title}</strong>
          <span className={css.track}>
            <span style={{ width: `${passed * 100}%` }} />
          </span>
        </span>
      </button>
      <button
        type='button'
        className={css.decline}
        aria-label={t("player.keep_watching")}
        title={t("player.keep_watching")}
        onMouseDown={keepFocus}
        onClick={onDecline}
      >
        <TideIcon name='close' size={20} />
      </button>
    </div>
  );
}
