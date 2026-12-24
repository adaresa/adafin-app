import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions } from "react-native";
import { READER_WIDTH_STORAGE_KEY } from "@/constants/Manhwa";
import type { Chapter } from "@/features/manhwa/api/chapters";
import { usePageTitle } from "@/features/shell/usePageTitle";
import { storage } from "@/utils/mmkv";
import { chapterEnd } from "./chapterEnd";
import { EndOfChapter } from "./EndOfChapter";
import { closePages, openPages, releasePages } from "./pageCache.web";
import { readingPosition } from "./pages";
import type { ReaderStrip as PhoneStrip } from "./ReaderStrip";
import css from "./ReaderStrip.module.css";
import { useReaderChapter } from "./useReaderChapter";
import { ChaptersPanel, PANEL_WIDTH } from "./web/ChaptersPanel";
import { BarButton, ReaderBars } from "./web/ReaderBars";
import { readerAction, readerScroll } from "./web/readerKeys";
import { StripPage } from "./web/StripPage";
import {
  BAR,
  keepPlace,
  readWidth,
  stepWidth,
  stripLayout,
} from "./web/stripLayout";
import { useFullScreen } from "./web/useFullScreen";

/** The pointer this close to the top or bottom brings the bars back. */
const EDGE = 96;
/** From this window width the chapter list stands beside the page. */
const DOCKS_FROM = 1080;
/** Small scrolls leave the bars as they are. */
const SCROLL_SLACK = 6;

/** A chapter in a browser: the strip in the middle of the window, read with the wheel or the keyboard. */
export const ReaderStrip: typeof PhoneStrip = (props) => {
  const { t } = useTranslation();
  const { pages, chapter, title, seriesTitle, previous, next, bookId } = props;
  const reading = useReaderChapter(props);
  const { count, pageCount, openedAt, urlOf, measured, moveTo, leaveTo } =
    reading;
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const [chosenWidth, setChosenWidth] = useState(() =>
    readWidth(storage.getNumber(READER_WIDTH_STORAGE_KEY)),
  );
  const [panel, setPanel] = useState(false);
  // Beside the page where there is room for both, else over it.
  const docked = panel && windowWidth >= DOCKS_FROM;
  const room = docked ? windowWidth - PANEL_WIDTH : windowWidth;
  const width = Math.min(chosenWidth, room);
  const layout = useMemo(
    () => stripLayout(pages, width, measured),
    [pages, width, measured],
  );
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const drawn = useRef<typeof layout | undefined>(undefined);
  const fullScreen = useFullScreen();

  // `shown` by scrolling and clicks, `near` by the pointer at an edge.
  const [shown, setShown] = useState(true);
  const [near, setNear] = useState(false);

  const look = () => {
    const el = scroller.current;
    if (!el) return;
    moveTo(
      readingPosition(
        (index) => ({ y: layout.tops[index], height: layout.heights[index] }),
        count,
        el.scrollTop,
        el.clientHeight,
      ),
    );
  };

  /** Where the page itself last put the strip: any other place is the reader's doing. */
  const placed = useRef<number | undefined>(0);
  const lastTop = useRef(0);
  const place = (top: number) => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = top;
    placed.current = el.scrollTop;
    lastTop.current = el.scrollTop;
    look();
  };
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || drawn.current === layout) return;
    const before = drawn.current;
    drawn.current = layout;
    place(
      before
        ? keepPlace(before, layout, el.scrollTop, el.clientHeight)
        : layout.tops[openedAt - 1] - BAR,
    );
  });

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    const top = el.scrollTop;
    if (placed.current === undefined || Math.abs(top - placed.current) > 1) {
      placed.current = undefined;
      reading.onUserScroll();
      const moved = top - lastTop.current;
      const atEnd = top + el.clientHeight >= layout.height;
      if (top < EDGE || atEnd) setShown(true);
      else if (moved > SCROLL_SLACK) {
        setShown(false);
        setNear(false);
      }
      if (Math.abs(moved) > SCROLL_SLACK) lastTop.current = top;
    }
    look();
  };

  // A chapter shorter than the window never scrolls, but reading on still counts.
  const readOn = () => {
    reading.onUserScroll();
    look();
  };

  const focusStrip = () => scroller.current?.focus({ preventScroll: true });
  const closePanel = () => {
    setPanel(false);
    focusStrip();
  };
  const open = (target: Chapter) => {
    if (target.id === bookId) closePanel();
    else leaveTo(target);
  };
  const close = () => {
    fullScreen.leave();
    leaveTo(undefined);
  };
  const resize = (by: 1 | -1) => {
    const width = stepWidth(chosenWidth, by, room);
    setChosenWidth(width);
    storage.set(READER_WIDTH_STORAGE_KEY, width);
  };
  const canPanel = Boolean(props.chaptersSheet && chapter);

  const onKey = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const inField = target instanceof HTMLInputElement;
    const action = readerAction(event);
    if (inField && action !== "close") return;
    const scroll = readerScroll(event);
    if (scroll !== undefined) {
      // Space presses a focused button; a list of its own scrolls itself.
      if (target instanceof HTMLButtonElement) return;
      const el = scroller.current;
      if (scroll > 0) readOn();
      // Focused, the browser scrolls it by itself, smoothly while a key is held.
      if (!el || document.activeElement === el) return;
      event.preventDefault();
      el.focus({ preventScroll: true });
      if (Number.isFinite(scroll)) {
        el.scrollBy({ top: scroll * el.clientHeight, behavior: "smooth" });
      } else el.scrollTo({ top: scroll > 0 ? el.scrollHeight : 0 });
      return;
    }
    if (!action) return;
    event.preventDefault();
    switch (action) {
      case "close":
        if (panel) closePanel();
        else if (document.fullscreenElement) fullScreen.leave();
        else close();
        break;
      case "next":
        if (next) leaveTo(next);
        break;
      case "previous":
        if (previous) leaveTo(previous);
        break;
      case "chapters":
        if (panel) closePanel();
        else if (canPanel) setPanel(true);
        break;
      case "fullScreen":
        fullScreen.toggle?.();
        break;
      case "wider":
        resize(1);
        break;
      case "narrower":
        resize(-1);
        break;
    }
  };
  const latestKey = useRef(onKey);
  latestKey.current = onKey;
  const panelOpen = useRef(panel);
  panelOpen.current = panel;
  useEffect(() => {
    const listen = (event: KeyboardEvent) => latestKey.current(event);
    // A button pressed with the pointer would keep the scrolling keys to itself.
    const release = (event: MouseEvent) => {
      if (panelOpen.current || event.detail === 0) return;
      if (root.current?.contains(event.target as Node)) focusStrip();
    };
    window.addEventListener("keydown", listen);
    window.addEventListener("click", release);
    return () => {
      window.removeEventListener("keydown", listen);
      window.removeEventListener("click", release);
    };
  }, []);
  useEffect(focusStrip, []);

  usePageTitle(seriesTitle ? `${title} · ${seriesTitle}` : title);

  // Named before the chapter that closes lets go, so that its pages fetched
  // ahead stay: layout effects run before the clean-up below.
  useLayoutEffect(() => {
    openPages(pages.map(urlOf));
    return closePages;
  }, [pages, urlOf]);
  useEffect(() => releasePages, []);

  const visible = shown || near || (panel && !docked);
  const step = (target: Chapter | undefined) =>
    target
      ? { number: target.number, onPress: () => leaveTo(target) }
      : undefined;

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the pointer only brings the bars back
    <div
      ref={root}
      className={css.reader}
      onMouseMove={({ clientY }) =>
        setNear(clientY < EDGE || clientY > windowHeight - EDGE)
      }
      onMouseLeave={() => setNear(false)}
    >
      <div className={css.main} style={{ right: windowWidth - room }}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: a click only shows or hides the bars, as the Tab key does */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: same */}
        <div
          ref={scroller}
          className={css.scroller}
          tabIndex={-1}
          onScroll={onScroll}
          onWheel={(event) => {
            if (event.deltaY > 0) readOn();
          }}
          onClick={() => {
            if (panel && !docked) closePanel();
            else setShown((value) => !value);
          }}
        >
          <div className={css.strip} style={{ width, paddingTop: BAR }}>
            {pages.map((page, index) => (
              <StripPage
                key={page.number}
                page={page}
                count={pageCount}
                uri={urlOf(page)}
                height={layout.heights[index]}
                scroller={scroller}
                loader={reading.loader}
                probe={reading.probe}
                retryEpoch={reading.retryEpoch}
                onChapterFailure={props.onChapterFailure}
                onMeasured={reading.onMeasured}
              />
            ))}
          </div>
          <EndOfChapter
            end={chapterEnd({
              chapter,
              next,
              source: props.source,
              isDownloaded: props.isDownloaded,
            })}
            number={chapter?.number}
            seriesTitle={seriesTitle}
            bottomInset={0}
            onNext={(target) => {
              readOn();
              leaveTo(target);
            }}
            onBack={close}
          />
        </div>
        <ReaderBars
          visible={visible}
          title={title}
          subtitle={seriesTitle}
          position={reading.shownPage}
          count={pageCount}
          onBack={close}
          previous={step(previous)}
          next={step(next)}
          onSeek={(page) => {
            const target = reading.seek(page);
            if (target) place(layout.tops[target - 1] - BAR);
          }}
          tools={
            <>
              <div className={css.widths}>
                <BarButton
                  icon='minus'
                  label={t("adafin.reader.narrower")}
                  action='narrower'
                  disabled={stepWidth(chosenWidth, -1, room) >= width}
                  onPress={() => resize(-1)}
                />
                <BarButton
                  icon='add'
                  label={t("adafin.reader.wider")}
                  action='wider'
                  disabled={stepWidth(chosenWidth, 1, room) <= width}
                  onPress={() => resize(1)}
                />
              </div>
              {fullScreen.toggle ? (
                <BarButton
                  icon={fullScreen.on ? "zoomOut" : "zoomIn"}
                  label={t("player.full_screen")}
                  action='fullScreen'
                  pressed={fullScreen.on}
                  onPress={fullScreen.toggle}
                />
              ) : null}
              {canPanel ? (
                <BarButton
                  icon='chapters'
                  label={t("adafin.reader.chapters")}
                  action='chapters'
                  pressed={panel}
                  onPress={() => setPanel(true)}
                />
              ) : null}
            </>
          }
        />
      </div>
      {panel && props.chaptersSheet ? (
        <ChaptersPanel
          source={props.chaptersSheet}
          currentId={bookId}
          position={reading.shownPage}
          count={pageCount}
          onOpen={open}
          onClose={closePanel}
        />
      ) : null}
    </div>
  );
};
