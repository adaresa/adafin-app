import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import css from "./WebStrip.module.css";

export interface WebStripProps {
  /** How many children there are: the arrows are looked at again when it changes. */
  count: number;
  /** The child to begin at. */
  start?: number;
  children: ReactNode;
}

/** A strip that scrolls sideways between the page's margins, with arrows at its ends under the pointer. */
export function WebStrip({ count, start, children }: WebStripProps) {
  const { t } = useTranslation();
  const strip = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });
  const look = useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const atStart = el.scrollLeft < 8;
    const atEnd = el.scrollLeft + el.clientWidth > el.scrollWidth - 8;
    setEnds((was) =>
      was.start === atStart && was.end === atEnd
        ? was
        : { start: atStart, end: atEnd },
    );
  }, []);
  // The window's size decides whether there is more to the side, as `count` does.
  useEffect(() => {
    if (!strip.current) return;
    const observer = new ResizeObserver(look);
    observer.observe(strip.current);
    return () => observer.disconnect();
  }, [look]);
  useEffect(look, [look, count]);
  const ready = start !== undefined && start < count;
  useLayoutEffect(() => {
    const el = strip.current;
    const [first, child] = [el?.children[0], el?.children[start ?? 0]];
    if (!ready || !el || !first || !child) return;
    el.scrollLeft +=
      child.getBoundingClientRect().left - first.getBoundingClientRect().left;
  }, [ready, start]);
  const turn = (by: 1 | -1) =>
    strip.current?.scrollBy({
      left: by * strip.current.clientWidth * 0.8,
      behavior: "smooth",
    });

  return (
    <div className={css.strip}>
      <div ref={strip} className={css.items} onScroll={look}>
        {children}
      </div>
      {/* For the pointer only: the keyboard goes from child to child, and the strip follows. */}
      {ends.start ? null : (
        <button
          type='button'
          tabIndex={-1}
          className={`${css.arrow} ${css.back}`}
          aria-label={t("player.previous_item")}
          onClick={() => turn(-1)}
        >
          <TideIcon name='chevronLeft' size={30} color={tide.text} />
        </button>
      )}
      {ends.end ? null : (
        <button
          type='button'
          tabIndex={-1}
          className={`${css.arrow} ${css.on}`}
          aria-label={t("player.next_item")}
          onClick={() => turn(1)}
        >
          <TideIcon name='chevronRight' size={30} color={tide.text} />
        </button>
      )}
    </div>
  );
}
