import { ClampedText } from "./ClampedText";
import css from "./DetailOverview.module.css";

/** Enough for most overviews; a longer one would push Play down the page. */
const LINES = 5;

/** The overview in a browser, at a width that reads well. */
export function DetailOverview({ text }: { text?: string | null }) {
  const body = text?.trim();
  return body ? (
    <div className={css.text}>
      <ClampedText key={body} text={body} lines={LINES} />
    </div>
  ) : null;
}
