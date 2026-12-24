import { type ReactNode, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import type { ChapterStepTarget } from "../ReaderChrome";
import css from "./ReaderBars.module.css";
import { KEY_OF, type ReaderAction } from "./readerKeys";

export function BarButton({
  icon,
  label,
  action,
  pressed,
  disabled,
  onPress,
}: {
  icon: TideIconName;
  label: string;
  /** Names its key in the tooltip. */
  action?: keyof typeof KEY_OF;
  pressed?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type='button'
      className={css.icon}
      aria-label={label}
      aria-pressed={pressed}
      title={
        action
          ? t("adafin.reader.with_key", { label, key: KEY_OF[action] })
          : label
      }
      disabled={disabled}
      onClick={onPress}
    >
      <TideIcon name={icon} size={22} color={tide.text} />
    </button>
  );
}

function Step({
  action,
  step,
}: {
  action: Extract<ReaderAction, "next" | "previous">;
  step?: ChapterStepTarget;
}) {
  const { t } = useTranslation();
  const back = action === "previous";
  if (!step) return <span className={css.step} />;
  const label = t(
    back
      ? "adafin.reader.previous_chapter_number"
      : "adafin.reader.next_chapter_number",
    { number: step.number },
  );
  return (
    <button
      type='button'
      className={css.step}
      aria-label={label}
      title={t("adafin.reader.with_key", { label, key: KEY_OF[action] })}
      onClick={step.onPress}
    >
      {back ? (
        <TideIcon name='chevronLeft' size={18} color={tide.text} />
      ) : null}
      {t("adafin.reader.chapter_short", { number: step.number })}
      {back ? null : (
        <TideIcon name='chevronRight' size={18} color={tide.text} />
      )}
    </button>
  );
}

/** Shows the page under the pointer; the strip jumps on release. */
function Slider({
  position,
  count,
  onSeek,
}: {
  position: number;
  count: number;
  onSeek: (page: number) => void;
}) {
  const { t } = useTranslation();
  const [held, setHeld] = useState<number>();
  // The strip moved: the slider follows it again.
  useEffect(() => setHeld(undefined), [position]);
  const page = held ?? position;
  const jump = () => {
    if (held !== undefined && held !== position) onSeek(held);
  };
  const share = count > 1 ? ((page - 1) / (count - 1)) * 100 : 100;
  return (
    <div className={css.slider}>
      <span>{page}</span>
      <input
        type='range'
        min={1}
        max={count}
        value={page}
        disabled={count < 2}
        aria-label={t("adafin.reader.page_slider")}
        aria-valuetext={t("adafin.reader.page_label", { page, count })}
        style={{
          background: `linear-gradient(90deg, var(--accent) ${share}%, var(--track) ${share}%)`,
        }}
        onChange={(event) => setHeld(Number(event.target.value))}
        onPointerUp={jump}
        onKeyUp={jump}
      />
      <span>{count}</span>
    </div>
  );
}

/** The reader's two bars in a browser, for a chapter and for what stands in for one. */
export function ReaderBars({
  visible,
  title,
  subtitle,
  position,
  count,
  onBack,
  previous,
  next,
  onSeek,
  tools,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  position: number;
  count: number;
  onBack: () => void;
  previous?: ChapterStepTarget;
  next?: ChapterStepTarget;
  onSeek?: (page: number) => void;
  /** The top bar's right side. */
  tools?: ReactNode;
}) {
  const { t } = useTranslation();
  const hidden = visible ? "" : css.hidden;
  return (
    <>
      <header className={`${css.top} ${hidden}`}>
        <BarButton
          icon='back'
          label={t("adafin.reader.back")}
          onPress={onBack}
        />
        <div className={css.titles}>
          <h1>{title}</h1>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
        {tools}
      </header>
      {count > 0 && onSeek ? (
        <footer className={`${css.bottom} ${hidden}`}>
          <Step action='previous' step={previous} />
          <Slider position={position} count={count} onSeek={onSeek} />
          <Step action='next' step={next} />
        </footer>
      ) : null}
    </>
  );
}
