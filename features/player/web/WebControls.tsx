import type {
  BaseItemDto,
  MediaStream,
} from "@jellyfin/sdk/lib/generated-client/models";
import { type PointerEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { SizedSymbol } from "@/design/components/SizedSymbol";
import { ticksToSeconds } from "@/utils/time";
import css from "./WebControls.module.css";

const SKIP_S = 10;

const ICONS = {
  back: "arrow_back",
  play: "play_arrow",
  pause: "pause",
  rewind: "replay_10",
  forward: "forward_10",
  next: "skip_next",
  volume: "volume_up",
  muted: "volume_off",
  tracks: "subtitles",
  fullScreen: "fullscreen",
} as const;

/** "4:05", "1:02:09". */
const clock = (seconds: number): string => {
  const whole = Math.max(0, Math.floor(seconds));
  const parts = [Math.floor(whole / 60) % 60, whole % 60];
  const hours = Math.floor(whole / 3600);
  if (hours > 0) parts.unshift(hours);
  return parts
    .map((part, i) => (i === 0 ? String(part) : String(part).padStart(2, "0")))
    .join(":");
};

function IconButton({
  icon,
  label,
  size = 30,
  onClick,
}: {
  icon: keyof typeof ICONS;
  label: string;
  size?: number;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      className={css.icon}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <SizedSymbol
        name={{ ios: "play", android: ICONS[icon] }}
        size={size}
        tintColor={tide.text}
      />
    </button>
  );
}

function Timeline({
  time,
  buffered,
  length,
  onSeek,
}: {
  time: number;
  buffered: number;
  length: number;
  onSeek: (to: number) => void;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const at = (event: PointerEvent) => {
    const box = bar.current?.getBoundingClientRect();
    if (!box) return 0;
    const part = (event.clientX - box.left) / box.width;
    return Math.min(1, Math.max(0, part)) * length;
  };
  const percent = (value: number) =>
    `${length > 0 ? Math.min(100, (value / length) * 100) : 0}%`;
  const shown = drag ?? time;
  return (
    <div
      ref={bar}
      className={css.timeline}
      role='slider'
      tabIndex={-1}
      aria-valuemin={0}
      aria-valuemax={Math.round(length)}
      aria-valuenow={Math.round(shown)}
      aria-valuetext={clock(shown)}
      onPointerMove={(event) => {
        setHover(at(event));
        if (drag !== null) setDrag(at(event));
      }}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag(at(event));
      }}
      onPointerUp={(event) => {
        onSeek(at(event));
        setDrag(null);
      }}
    >
      <div className={css.rail}>
        <span className={css.buffered} style={{ width: percent(buffered) }} />
        <span className={css.played} style={{ width: percent(shown) }} />
      </div>
      <span className={css.thumb} style={{ left: percent(shown) }} />
      {hover !== null ? (
        <span className={css.hover} style={{ left: percent(hover) }}>
          {clock(hover)}
        </span>
      ) : null}
    </div>
  );
}

export function WebControls({
  shown,
  item,
  streams,
  playing,
  time,
  buffered,
  volume,
  audioIndex,
  subtitleIndex,
  onMenu,
  onToggle,
  onSeek,
  onVolume,
  onMute,
  onFullScreen,
  onClose,
  onNext,
  onAudio,
  onSubtitle,
}: {
  shown: boolean;
  item: BaseItemDto;
  streams: MediaStream[];
  playing: boolean;
  time: number;
  buffered: number;
  volume: number;
  audioIndex: number;
  subtitleIndex: number;
  onMenu: (open: boolean) => void;
  onToggle: () => void;
  onSeek: (to: number) => void;
  onVolume: (to: number) => void;
  onMute: () => void;
  onFullScreen: () => void;
  onClose: () => void;
  onNext?: () => void;
  onAudio: (index: number) => void;
  onSubtitle: (index: number) => void;
}) {
  const { t } = useTranslation();
  const [menu, setMenu] = useState(false);
  const openMenu = (open: boolean) => {
    setMenu(open);
    onMenu(open);
  };
  const length = ticksToSeconds(item.RunTimeTicks ?? 0);
  const episode = item.Type === "Episode";
  const lists = [
    {
      title: t("player.menu.audio"),
      chosen: audioIndex,
      choose: onAudio,
      options: streams.filter((s) => s.Type === "Audio"),
    },
    {
      title: t("player.menu.subtitles"),
      chosen: subtitleIndex,
      choose: onSubtitle,
      options: [
        { Index: -1, DisplayTitle: t("player.subtitles_off") },
        ...streams.filter((s) => s.Type === "Subtitle"),
      ],
    },
  ];

  return (
    <div className={`${css.controls} ${shown ? "" : css.hidden}`}>
      <div className={css.top}>
        <IconButton icon='back' label={t("common.back")} onClick={onClose} />
        <div>
          <strong>{episode ? item.SeriesName : item.Name}</strong>
          {episode ? (
            <span>
              S{item.ParentIndexNumber} E{item.IndexNumber} · {item.Name}
            </span>
          ) : null}
        </div>
      </div>
      {menu ? (
        <div className={css.menu}>
          {lists.map(({ title, chosen, choose, options }) => (
            <div key={title}>
              <h3>{title}</h3>
              {options.map((option) => (
                <button
                  key={option.Index}
                  type='button'
                  aria-pressed={option.Index === chosen}
                  onClick={() => {
                    choose(option.Index ?? -1);
                    openMenu(false);
                  }}
                >
                  {option.DisplayTitle}
                </button>
              ))}
            </div>
          ))}
        </div>
      ) : null}
      <div className={css.bottom}>
        <Timeline
          time={time}
          buffered={buffered}
          length={length}
          onSeek={onSeek}
        />
        <div className={css.buttons}>
          <IconButton
            icon={playing ? "pause" : "play"}
            label={t(playing ? "player.pause" : "player.play")}
            size={38}
            onClick={onToggle}
          />
          <IconButton
            icon='rewind'
            label={`−${SKIP_S} s`}
            onClick={() => onSeek(time - SKIP_S)}
          />
          <IconButton
            icon='forward'
            label={`+${SKIP_S} s`}
            onClick={() => onSeek(time + SKIP_S)}
          />
          <IconButton
            icon={volume > 0 ? "volume" : "muted"}
            label={t("player.mute")}
            onClick={onMute}
          />
          <input
            type='range'
            className={css.volume}
            aria-label={t("player.mute")}
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(event) => onVolume(Number(event.target.value))}
          />
          <span className={css.time}>
            {clock(time)} / {clock(length)}
          </span>
          <span className={css.gap} />
          {onNext ? (
            <IconButton
              icon='next'
              label={t("player.next_episode")}
              onClick={onNext}
            />
          ) : null}
          <IconButton
            icon='tracks'
            label={t("player.menu.subtitles")}
            onClick={() => openMenu(!menu)}
          />
          <IconButton
            icon='fullScreen'
            label={t("player.full_screen")}
            onClick={onFullScreen}
          />
        </div>
      </div>
    </div>
  );
}
