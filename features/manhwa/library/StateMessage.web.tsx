import type { StateViewProps } from "./StateMessage";
import css from "./StateMessage.module.css";

/** Why there is nothing to read, in the middle of the page, and the way on. */
export function StateView({
  title,
  message,
  actionLabel,
  onAction,
  busy,
}: StateViewProps) {
  return (
    <div className={css.state} role='status'>
      <h2>{title}</h2>
      {message ? <p>{message}</p> : null}
      {actionLabel && onAction ? (
        <button type='button' disabled={busy} onClick={onAction}>
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}
