import type {
  BaseItemDto,
  ChapterInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { calculateTrickplayTile } from "@/hooks/useTrickplay";
import { apiAtom } from "@/utils/atoms/api";
import { chapterAt, chapterMarkers, formatChapterTime } from "@/utils/chapters";
import { msToTicks } from "@/utils/time";
import { generateTrickplayUrl, getTrickplayInfo } from "@/utils/trickplay";
import css from "./Timeline.module.css";

const PREVIEW_WIDTH = 232;

/** The frame at a place in the video, from the sheets the server made beforehand. */
function Frame({
  item,
  sourceId,
  at,
}: {
  item: BaseItemDto;
  sourceId?: string | null;
  /** In seconds. */
  at: number;
}) {
  const api = useAtomValue(apiAtom);
  const info = useMemo(
    () => getTrickplayInfo(item, sourceId),
    [item, sourceId],
  );
  if (!info) return null;
  const { sheetIndex, x, y } = calculateTrickplayTile(
    msToTicks(at * 1000),
    info,
  );
  const url = generateTrickplayUrl(item, sheetIndex, api, sourceId);
  if (!url) return null;
  const height = PREVIEW_WIDTH / info.aspectRatio;
  return (
    <span
      className={css.frame}
      style={{
        width: PREVIEW_WIDTH,
        height,
        backgroundImage: `url("${url}")`,
        backgroundSize: `${PREVIEW_WIDTH * info.data.TileWidth}px ${height * info.data.TileHeight}px`,
        backgroundPosition: `${-x * PREVIEW_WIDTH}px ${-y * height}px`,
      }}
    />
  );
}

const useChapterName = (chapters: ChapterInfo[] | null | undefined) => {
  const { t } = useTranslation();
  return (at: number) => {
    if ((chapters?.length ?? 0) < 2) return null;
    const chapter = chapterAt(at * 1000, chapters);
    if (!chapter) return null;
    return (
      chapter.name ??
      t("chapters.chapter_number", { number: chapter.index + 1 })
    );
  };
};

/** Where the video is, its chapters, and what is at the place pointed at. All in seconds. */
export function Timeline({
  item,
  sourceId,
  time,
  buffered,
  length,
  onSeek,
  onHold,
}: {
  item: BaseItemDto;
  sourceId?: string | null;
  time: number;
  buffered: number;
  length: number;
  onSeek: (to: number) => void;
  /** The handle was taken or let go. */
  onHold: (held: boolean) => void;
}) {
  const { t } = useTranslation();
  const bar = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const chapterName = useChapterName(item.Chapters);

  const at = (event: PointerEvent) => {
    const box = bar.current?.getBoundingClientRect();
    if (!box) return 0;
    const part = (event.clientX - box.left) / box.width;
    return Math.min(1, Math.max(0, part)) * length;
  };
  const pieces = useMemo(() => {
    const starts = chapterMarkers(item.Chapters, length * 1000)
      .map(({ positionMs }) => positionMs / 1000)
      .filter((start) => start > 0);
    const edges = [0, ...starts, length];
    return edges
      .slice(0, -1)
      .map((from, i) => ({ from, to: edges[i + 1] }))
      .filter(({ from, to }) => to > from);
  }, [item.Chapters, length]);

  const place = drag ?? time;
  const percent = (value: number) =>
    length > 0 ? Math.min(100, Math.max(0, (value / length) * 100)) : 0;
  const filled = (value: number, { from, to }: { from: number; to: number }) =>
    `${Math.min(1, Math.max(0, (value - from) / (to - from))) * 100}%`;
  const looked = drag ?? hover;
  const name = looked === null ? null : chapterName(looked);

  // Held inside the page's edges, however near an end it points.
  const preview = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const width = bar.current?.clientWidth ?? 0;
    const half = (preview.current?.offsetWidth ?? 0) / 2;
    if (looked === null || width === 0 || length === 0) return;
    const x = (looked / length) * width;
    setShift(Math.min(Math.max(x, half), Math.max(half, width - half)));
  }, [looked, length]);

  const letGo = () => {
    setDrag(null);
    onHold(false);
  };

  return (
    <div
      ref={bar}
      className={`${css.timeline} ${drag === null ? "" : css.held}`}
      role='slider'
      tabIndex={0}
      aria-label={t("player.position")}
      aria-valuemin={0}
      aria-valuemax={Math.round(length)}
      aria-valuenow={Math.round(place)}
      aria-valuetext={t("player.position_of", {
        position: formatChapterTime(place * 1000),
        duration: formatChapterTime(length * 1000),
      })}
      onPointerMove={(event) => {
        if (drag !== null) setDrag(at(event));
        else if (event.pointerType === "mouse") setHover(at(event));
      }}
      onPointerLeave={() => setHover(null)}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        // The keys stay the player's: a click leaves no focus behind.
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDrag(at(event));
        onHold(true);
      }}
      onPointerUp={(event) => {
        if (drag === null) return;
        onSeek(at(event));
        letGo();
      }}
      onPointerCancel={letGo}
    >
      <div className={css.rail}>
        {pieces.map((piece) => (
          <span
            key={piece.from}
            className={`${css.piece} ${looked !== null && looked >= piece.from && looked < piece.to ? css.pointed : ""}`}
            style={{ flexGrow: piece.to - piece.from }}
          >
            <span
              className={css.buffered}
              style={{ width: filled(buffered, piece) }}
            />
            {hover !== null && drag === null ? (
              <span
                className={css.ahead}
                style={{ width: filled(hover, piece) }}
              />
            ) : null}
            <span
              className={css.played}
              style={{ width: filled(place, piece) }}
            />
          </span>
        ))}
      </div>
      <span className={css.knob} style={{ left: `${percent(place)}%` }} />
      {looked !== null ? (
        <div ref={preview} className={css.preview} style={{ left: shift }}>
          <Frame item={item} sourceId={sourceId} at={looked} />
          <strong>{formatChapterTime(looked * 1000)}</strong>
          {name ? <span className={css.name}>{name}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
