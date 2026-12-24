import type { ReactNode, Ref } from "react";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import css from "./PlayerButton.module.css";

/** A click leaves no focus behind, so the space bar still pauses; the Tab key does. */
export const keepFocus = (event: { preventDefault: () => void }) =>
  event.preventDefault();

/** A round control of the player, with its name shown over it on hover. */
export function PlayerButton({
  icon,
  label,
  size = 28,
  expanded,
  hint,
  onClick,
  ref,
}: {
  icon: TideIconName | ReactNode;
  label: string;
  size?: number;
  /** For one that opens a menu: whether it is open. */
  expanded?: boolean;
  /** The key that does the same. */
  hint?: string;
  onClick: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <button
      ref={ref}
      type='button'
      className={css.button}
      aria-label={label}
      aria-expanded={expanded}
      aria-haspopup={expanded === undefined ? undefined : "dialog"}
      onMouseDown={keepFocus}
      onClick={onClick}
    >
      {typeof icon === "string" ? (
        <TideIcon name={icon as TideIconName} size={size} />
      ) : (
        icon
      )}
      {expanded ? null : (
        <span className={css.tip} aria-hidden>
          {label}
          {hint ? <kbd>{hint}</kbd> : null}
        </span>
      )}
    </button>
  );
}
