import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SizedSymbol } from "@/design/components/SizedSymbol";
import { chapterAt, formatChapterTime } from "@/utils/chapters";
import { episodePosition } from "@/utils/media/format";
import { keepFocus, PlayerButton } from "./PlayerButton";
import { Timeline } from "./Timeline";
import css from "./WebControls.module.css";

export type Menu = "episodes" | "tracks" | "chapters" | "more";

/** The glyphs that carry their number: other lengths get a plain arrow. */
const COUNTED = [5, 10, 30];

/** A round arrow with the seconds in it, for the length chosen in Settings. */
function SkipIcon({ seconds, back }: { seconds: number; back: boolean }) {
  const way = back ? "replay" : "forward";
  const plain = back ? "fast_rewind" : "fast_forward";
  const name = COUNTED.includes(seconds)
    ? (`${way}_${seconds as 5 | 10 | 30}` as const)
    : plain;
  return (
    <SizedSymbol
      name={{ ios: "goforward", android: name }}
      size={30}
      tintColor='currentColor'
    />
  );
}

export interface WebControlsProps {
  item: BaseItemDto;
  sourceId?: string | null;
  shown: boolean;
  live: boolean;
  playing: boolean;
  /** Seconds, as are the lengths. */
  time: number;
  length: number;
  buffered: number;
  volume: number;
  fullScreen: boolean;
  back: number;
  forward: number;
  menu: Menu | null;
  /** The open menu, drawn by the player. */
  children: ReactNode;
  onMenu: (menu: Menu) => void;
  onToggle: () => void;
  onSeek: (to: number) => void;
  onHold: (held: boolean) => void;
  onSkip: (by: number) => void;
  onVolume: (to: number) => void;
  onMute: () => void;
  /** Absent where the browser has none for a page. */
  onFullScreen?: () => void;
  onClose: () => void;
  onNext?: () => void;
}

export function WebControls({
  item,
  sourceId,
  shown,
  live,
  playing,
  time,
  length,
  buffered,
  volume,
  fullScreen,
  back,
  forward,
  menu,
  children,
  onMenu,
  onToggle,
  onSeek,
  onHold,
  onSkip,
  onVolume,
  onMute,
  onFullScreen,
  onClose,
  onNext,
}: WebControlsProps) {
  const { t } = useTranslation();
  const chapter =
    !live && (item.Chapters?.length ?? 0) > 1
      ? chapterAt(time * 1000, item.Chapters)
      : null;
  const episode = item.Type === "Episode";

  return (
    <div className={`${css.controls} ${shown ? "" : css.hidden}`}>
      <div className={css.bottom}>
        {live ? null : (
          <Timeline
            item={item}
            sourceId={sourceId}
            time={time}
            buffered={buffered}
            length={length}
            onSeek={onSeek}
            onHold={onHold}
          />
        )}
        <div className={css.buttons}>
          <PlayerButton
            icon={playing ? "pause" : "play"}
            label={t(playing ? "player.pause" : "player.play")}
            size={38}
            onClick={onToggle}
          />
          {live ? null : (
            <>
              <PlayerButton
                icon={<SkipIcon seconds={back} back />}
                label={t("player.skip_back", { seconds: back })}
                onClick={() => onSkip(-back)}
              />
              <PlayerButton
                icon={<SkipIcon seconds={forward} back={false} />}
                label={t("player.skip_forward", { seconds: forward })}
                onClick={() => onSkip(forward)}
              />
            </>
          )}
          <div className={css.sound}>
            <PlayerButton
              icon={
                volume === 0 ? "muted" : volume < 0.5 ? "volumeDown" : "volume"
              }
              label={t("player.mute")}
              hint='M'
              onClick={onMute}
            />
            <input
              type='range'
              aria-label={t("player.volume")}
              min={0}
              max={1}
              step={0.05}
              value={volume}
              style={{
                background: `linear-gradient(to right, var(--text) ${volume * 100}%, var(--track-on-image) 0)`,
              }}
              onChange={(event) => onVolume(Number(event.target.value))}
              // Let go of, it hands the arrow keys back to the player.
              onPointerUp={(event) => event.currentTarget.blur()}
            />
          </div>
          {live ? (
            <span className={css.live}>{t("player.live")}</span>
          ) : (
            <span className={css.time}>
              {formatChapterTime(time * 1000)}
              <span> / {formatChapterTime(length * 1000)}</span>
            </span>
          )}
          {chapter ? (
            <span className={css.place}>
              <button
                type='button'
                className={css.chapter}
                aria-label={t("chapters.open")}
                aria-expanded={menu === "chapters"}
                onMouseDown={keepFocus}
                onClick={() => onMenu("chapters")}
              >
                {chapter.name ??
                  t("chapters.chapter_number", { number: chapter.index + 1 })}
              </button>
              {menu === "chapters" ? children : null}
            </span>
          ) : null}
          <span className={css.gap} />
          {onNext ? (
            <PlayerButton
              icon='nextItem'
              label={t(episode ? "player.next_episode" : "player.next_item")}
              hint='N'
              onClick={onNext}
            />
          ) : null}
          {episode && item.SeriesId ? (
            <PlayerButton
              icon='episodes'
              label={t("player.episodes")}
              expanded={menu === "episodes"}
              onClick={() => onMenu("episodes")}
            />
          ) : null}
          <PlayerButton
            icon='subtitles'
            label={t("player.audio_and_subtitles")}
            hint='C'
            expanded={menu === "tracks"}
            onClick={() => onMenu("tracks")}
          />
          <PlayerButton
            icon='settings'
            label={t("player.more")}
            expanded={menu === "more"}
            onClick={() => onMenu("more")}
          />
          {onFullScreen ? (
            <PlayerButton
              icon={
                <SizedSymbol
                  name={{
                    ios: "arrow.up.left.and.arrow.down.right",
                    android: fullScreen ? "fullscreen_exit" : "fullscreen",
                  }}
                  size={32}
                  tintColor='currentColor'
                />
              }
              label={t("player.full_screen")}
              hint='F'
              onClick={onFullScreen}
            />
          ) : null}
          {menu === "chapters" ? null : children}
        </div>
      </div>
      {/* After the rest, so the Tab key comes to it last. */}
      <div className={css.top}>
        <button
          type='button'
          className={css.close}
          aria-label={t("player.close_player")}
          onMouseDown={keepFocus}
          onClick={onClose}
        >
          <SizedSymbol
            name={{ ios: "chevron.backward", android: "arrow_back" }}
            size={28}
            tintColor='currentColor'
          />
        </button>
        <PlayerTitle item={item} />
      </div>
    </div>
  );
}

export function PlayerTitle({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation();
  const episode = item.Type === "Episode";
  const under = episode
    ? [episodePosition(t, item.ParentIndexNumber, item.IndexNumber), item.Name]
        .filter(Boolean)
        .join(" · ")
    : item.ProductionYear;
  return (
    <div className={css.title}>
      <strong>{(episode && item.SeriesName) || item.Name}</strong>
      {under ? <span>{under}</span> : null}
    </div>
  );
}
