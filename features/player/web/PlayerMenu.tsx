import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { CardImage } from "@/design/components/CardImage";
import { TideIcon } from "@/design/components/TideIcon";
import { apiAtom } from "@/utils/atoms/api";
import {
  currentChapterIndex,
  formatChapterTime,
  sortedChapters,
} from "@/utils/chapters";
import { unitFromJellyfin } from "@/utils/media/fromJellyfin";
import { seasonLabel } from "@/utils/seasonLabel";
import { useEpisodePicker } from "../controls/hooks/useEpisodePicker";
import { keepFocus } from "./PlayerButton";
import css from "./PlayerMenu.module.css";

export interface MenuChoice {
  key: string;
  label: string;
  /** At the end of the row: a chapter's time. */
  value?: string;
  selected: boolean;
  choose: () => void;
}

/** A panel over the video, above the buttons that open it. The arrows walk through it. */
export function PlayerMenu({
  label,
  shape,
  children,
}: {
  label: string;
  /** `wide` for pictures; `start` lines its left side up with what opened it. */
  shape?: "wide" | "start";
  children: ReactNode;
}) {
  const menu = useRef<HTMLDivElement>(null);
  // Opens on what is chosen; the keys go on from there.
  useEffect(() => {
    const chosen = menu.current?.querySelectorAll<HTMLElement>(
      "[aria-checked=true], [aria-current=true]",
    );
    for (const row of chosen ?? []) row.scrollIntoView({ block: "center" });
    menu.current?.focus({ preventScroll: true });
  }, []);

  const walk = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || !(event.target instanceof HTMLElement)) return;
    if (event.target instanceof HTMLSelectElement) return;
    event.preventDefault();
    const rows = [...event.currentTarget.querySelectorAll("button")];
    const focused = rows.indexOf(event.target as HTMLButtonElement);
    const chosen = rows.findIndex((row) => row.matches("[aria-checked=true]"));
    const from = focused >= 0 ? focused + step : Math.max(0, chosen);
    rows[Math.min(rows.length - 1, Math.max(0, from))]?.focus();
  };
  return (
    <div
      ref={menu}
      role='dialog'
      aria-label={label}
      tabIndex={-1}
      className={`${css.menu} ${shape ? css[shape] : ""}`}
      onKeyDown={walk}
    >
      {children}
    </div>
  );
}

/** One list of which one thing is chosen. */
export function Choices({
  title,
  choices,
  children,
}: {
  title: string;
  choices: MenuChoice[];
  children?: ReactNode;
}) {
  return (
    <section className={css.column}>
      <h3>{title}</h3>
      <div role='radiogroup' aria-label={title} className={css.list}>
        {choices.map(({ key, label, value, selected, choose }) => (
          // biome-ignore lint/a11y/useSemanticElements: a row of a menu, not a form's field
          <button
            key={key}
            type='button'
            role='radio'
            aria-checked={selected}
            className={css.choice}
            onMouseDown={keepFocus}
            onClick={choose}
          >
            <span className={css.check}>
              {selected ? <TideIcon name='check' size={18} /> : null}
            </span>
            <span className={css.label}>{label}</span>
            {value ? <span className={css.value}>{value}</span> : null}
          </button>
        ))}
      </div>
      {children}
    </section>
  );
}

/** Less or more of something, in steps. */
export function Stepper({
  label,
  value,
  less,
  more,
}: {
  label: string;
  value: string;
  less: { label: string; run?: () => void };
  more: { label: string; run?: () => void };
}) {
  return (
    <div className={css.stepper}>
      <span className={css.label}>{label}</span>
      <button
        type='button'
        aria-label={less.label}
        disabled={!less.run}
        onMouseDown={keepFocus}
        onClick={less.run}
      >
        <TideIcon name='remove' size={18} />
      </button>
      <output>{value}</output>
      <button
        type='button'
        aria-label={more.label}
        disabled={!more.run}
        onMouseDown={keepFocus}
        onClick={more.run}
      >
        <TideIcon name='add' size={18} />
      </button>
    </div>
  );
}

export function ChapterChoices({
  item,
  time,
  onSeek,
}: {
  item: BaseItemDto;
  /** In seconds. */
  time: number;
  onSeek: (to: number) => void;
}) {
  const { t } = useTranslation();
  const current = currentChapterIndex(time * 1000, item.Chapters);
  return (
    <Choices
      title={t("chapters.title")}
      choices={sortedChapters(item.Chapters).map((chapter, index) => ({
        key: `${chapter.positionMs}-${index}`,
        label:
          chapter.name ?? t("chapters.chapter_number", { number: index + 1 }),
        value: formatChapterTime(chapter.positionMs),
        selected: index === current,
        choose: () => onSeek(chapter.positionMs / 1000),
      }))}
    />
  );
}

const THUMB_WIDTH = 148;

function EpisodeRow({
  episode,
  current,
  place,
  onPlay,
}: {
  episode: BaseItemDto;
  current: boolean;
  /** How far the video is, 0 to 1. */
  place: number;
  onPlay: (episode: BaseItemDto) => void;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const unit = useMemo(
    () => unitFromJellyfin(episode, { api, t, wideWidth: THUMB_WIDTH }),
    [episode, api, t],
  );
  if (!unit) return null;
  // The server's place for the one playing is behind; "Watched" needs no line.
  const watched = current
    ? place
    : unit.status === "finished"
      ? 0
      : (unit.progress?.fraction ?? 0);
  return (
    <button
      type='button'
      className={css.episode}
      aria-label={unit.accessibilityLabel}
      aria-current={current}
      onMouseDown={keepFocus}
      onClick={() => (current ? undefined : onPlay(episode))}
    >
      <span className={css.thumb}>
        <CardImage image={unit.wide} placeholder={unit.rowTitle} />
        {watched > 0 ? (
          <span className={css.watched}>
            <span style={{ width: `${watched * 100}%` }} />
          </span>
        ) : null}
      </span>
      <span className={css.about}>
        <strong>{unit.rowTitle}</strong>
        <span className={css.detail}>
          {current
            ? t("player.now_watching")
            : [unit.detail, unit.statusLabel].filter(Boolean).join(" · ")}
        </span>
        {episode.Overview ? (
          <span className={css.overview}>{episode.Overview}</span>
        ) : null}
      </span>
    </button>
  );
}

/** The show's episodes, a season at a time. */
export function EpisodeChoices({
  item,
  place,
  onPlay,
}: {
  item: BaseItemDto;
  /** How far the one playing is, 0 to 1. */
  place: number;
  onPlay: (episode: BaseItemDto) => void;
}) {
  const { t } = useTranslation();
  const {
    seasons,
    seasonIndex,
    pickSeason,
    seasonId,
    episodes,
    isLoading,
    failed,
  } = useEpisodePicker(item);
  // The list comes after the panel, or changes in it: at the one playing, or at its start.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!list.current) return;
    const current = list.current.querySelector("[aria-current=true]");
    if (current) current.scrollIntoView({ block: "center" });
    else list.current.scrollTop = 0;
  }, [seasonId, isLoading]);

  return (
    <section className={css.column}>
      <header className={css.season}>
        {seasons.length > 1 ? (
          <select
            aria-label={t("player.episodes")}
            value={String(seasonIndex)}
            onChange={(event) => pickSeason(Number(event.target.value))}
          >
            {seasons.map((season) => (
              <option key={season.Id} value={String(season.IndexNumber)}>
                {seasonLabel(t, season.Name, season.IndexNumber)}
              </option>
            ))}
          </select>
        ) : (
          <h3>{t("player.episodes")}</h3>
        )}
      </header>
      <div ref={list} className={css.list}>
        {failed ? (
          <p className={css.note}>{t("item_card.episodes_load_failed")}</p>
        ) : isLoading ? (
          <span className={css.spinner} />
        ) : (
          episodes?.map((episode) => (
            <EpisodeRow
              key={episode.Id}
              episode={episode}
              current={episode.Id === item.Id}
              place={place}
              onPlay={onPlay}
            />
          ))
        )}
      </div>
    </section>
  );
}

/** A row that does something rather than choose. */
export function MenuAction({
  icon,
  label,
  checked,
  onPress,
}: {
  icon: "previousItem" | "info";
  label: string;
  checked?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type='button'
      className={css.action}
      aria-pressed={checked}
      onMouseDown={keepFocus}
      onClick={onPress}
    >
      <TideIcon name={icon} size={20} />
      <span className={css.label}>{label}</span>
      {checked ? <TideIcon name='check' size={18} /> : null}
    </button>
  );
}
