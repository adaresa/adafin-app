import { memo, type RefObject, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { heldPage } from "../pageCache.web";
import type { PageLoader } from "../pageLoader";
import { type ReaderPage, sourcePage } from "../pages";
import type { ChapterFailure, PageFailure } from "../probe";
import { usePageLoad } from "../usePageLoad";
import css from "./StripPage.module.css";

/** Pages this far outside the window are fetched and drawn. */
const NEAR = "150% 0px";

interface Props {
  page: ReaderPage;
  /** The chapter's source pages, for the label. */
  count: number;
  uri: string;
  height: number;
  scroller: RefObject<HTMLElement | null>;
  loader: PageLoader;
  probe: (uri: string) => Promise<PageFailure>;
  retryEpoch: number;
  onChapterFailure: (failure: ChapterFailure) => void;
  onMeasured: (page: number, ratio: number) => void;
}

function NearPage({
  page,
  count,
  uri,
  loader,
  probe,
  retryEpoch,
  onChapterFailure,
  onMeasured,
}: Omit<Props, "height" | "scroller">) {
  const { t } = useTranslation();
  const { status, retry, drawFailed } = usePageLoad({
    uri,
    loader,
    probe,
    retryEpoch,
    onChapterFailure,
  });
  const number = sourcePage(page);
  if (status === "ready") {
    return (
      <img
        className={css.image}
        src={heldPage(uri)}
        alt={t("adafin.reader.page_label", { page: number, count })}
        draggable={false}
        decoding='async'
        onError={drawFailed}
        onLoad={({ currentTarget: { naturalWidth, naturalHeight } }) => {
          if (!(page.width && page.height) && naturalWidth > 0) {
            onMeasured(page.number, naturalHeight / naturalWidth);
          }
        }}
      />
    );
  }
  return (
    <div className={css.status}>
      {status === "gave_up" ? (
        <>
          <p>{t("adafin.reader.page_failed", { page: number })}</p>
          <button
            type='button'
            onClick={(event) => {
              event.stopPropagation();
              retry();
            }}
          >
            {t("adafin.manhwa.retry")}
          </button>
        </>
      ) : (
        <span className={css.spinner} />
      )}
    </div>
  );
}

/** One page of the strip in a browser: its place is always kept, its picture only near the window. */
export const StripPage = memo(function StripPage({
  height,
  scroller,
  ...page
}: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const observer = new IntersectionObserver(
      (entries) => setNear(entries[entries.length - 1].isIntersecting),
      { root: scroller.current, rootMargin: NEAR },
    );
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [scroller]);
  return (
    <div ref={box} className={css.page} style={{ height }}>
      {near ? <NearPage {...page} /> : null}
    </div>
  );
});
