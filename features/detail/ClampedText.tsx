import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import css from "./ClampedText.module.css";

/** A longer text in a browser: its first lines, and the rest on a press if there is more. */
export function ClampedText({ text, lines }: { text: string; lines: number }) {
  const { t } = useTranslation();
  const paragraph = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);

  // A wider window can show all of it. Open, there is nothing to measure.
  useLayoutEffect(() => {
    const element = paragraph.current;
    if (!element || open) return;
    const measure = () =>
      setLong(element.scrollHeight > element.clientHeight + 1);
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(element);
    return () => resized.disconnect();
  }, [open, text]);

  return (
    <>
      <p
        ref={paragraph}
        className={`${css.text} ${open ? "" : css.cut}`}
        style={open ? undefined : { WebkitLineClamp: lines }}
      >
        {text}
      </p>
      {long ? (
        <button
          type='button'
          className={css.more}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {t(open ? "item_card.show_less" : "item_card.show_more")}
        </button>
      ) : null}
    </>
  );
}
