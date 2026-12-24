import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useReached } from "@/hooks/useReached";
import css from "./WebListEnd.module.css";

/**
 * The end of a list that loads on as it scrolls in a browser. After a page that
 * couldn't load, only the user asks again: the end would still be in view, and
 * the list would ask without stopping.
 */
export function WebListEnd({
  onEnd,
  loading = false,
  failed = false,
  children,
}: {
  /** Fetches the next page; undefined when there is none. */
  onEnd?: () => void;
  loading?: boolean;
  /** The next page couldn't be fetched. */
  failed?: boolean;
  /** Shown while the next page loads. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const latest = useRef(onEnd);
  useEffect(() => {
    latest.current = onEnd;
  });
  const fetchMore = useCallback(() => latest.current?.(), []);
  // Watched anew after each page, also one that added nothing to the list.
  const watching = onEnd !== undefined && !loading && !failed;
  const end = useReached(watching ? fetchMore : undefined);
  return (
    <>
      {loading ? children : null}
      <div ref={end}>
        {failed && !loading ? (
          <p className={css.failed} role='status'>
            {t("adafin.watch.more_failed")}
            <button type='button' onClick={onEnd}>
              {t("adafin.search.retry")}
            </button>
          </p>
        ) : null}
      </div>
    </>
  );
}
