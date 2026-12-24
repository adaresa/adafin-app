import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import type { UnitsHeaderProps } from "./UnitsHeader";
import css from "./UnitsHeader.module.css";

/** The heading over a list of episodes or chapters in a browser; with a picker it is the button that opens it. */
export function UnitsHeader({
  title,
  onTitlePress,
  titleAccessibilityLabel,
  wrapTitle,
  trailing,
}: UnitsHeaderProps) {
  const picker = onTitlePress ? (
    <button
      type='button'
      className={css.picker}
      aria-label={titleAccessibilityLabel}
      aria-haspopup='menu'
      onClick={onTitlePress}
    >
      {title}
      <TideIcon name='chevronDown' size={24} color={tide.text2} />
    </button>
  ) : (
    title
  );
  return (
    <header className={css.header}>
      <h2 className={css.title}>{wrapTitle ? wrapTitle(picker) : picker}</h2>
      {trailing}
    </header>
  );
}
