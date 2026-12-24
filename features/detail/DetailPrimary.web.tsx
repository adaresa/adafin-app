import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { DetailPrimaryProps } from "./DetailPrimary";
import css from "./DetailPrimary.module.css";

/** The one primary action in a browser, with where you are in the title beside it. */
export function DetailPrimary({
  label,
  icon,
  onPress,
  disabled,
  accessory,
  playsOn,
  progressLine,
  progressSide,
  fraction,
  release,
  notice,
}: DetailPrimaryProps) {
  const progress = [progressLine, progressSide].filter(Boolean).join(" · ");
  const line = release ?? playsOn;
  return (
    <div className={css.row}>
      {label ? (
        <button
          type='button'
          className={css.button}
          disabled={disabled || !onPress}
          onClick={onPress}
        >
          {icon ? (
            <TideIcon name={icon} size={24} color={tide.onAccent} />
          ) : null}
          {label}
        </button>
      ) : null}
      {accessory}
      <div className={css.state}>
        {notice ? <span>{notice}</span> : null}
        {line ? <span className={css.accent}>{line}</span> : null}
        {progress ? <span>{progress}</span> : null}
        {progress && fraction !== undefined && fraction < 1 ? (
          <span className={css.track}>
            <span style={{ width: `${fraction * 100}%` }} />
          </span>
        ) : null}
      </div>
    </div>
  );
}
