import css from "./DetailOverview.module.css";

/** The overview in a browser: there is room for all of it, at a width that reads well. */
export function DetailOverview({ text }: { text?: string | null }) {
  const body = text?.trim();
  return body ? <p className={css.text}>{body}</p> : null;
}
