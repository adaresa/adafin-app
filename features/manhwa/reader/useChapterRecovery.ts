import { useCallback, useRef, useState } from "react";
import type { ReaderPage } from "./pages";
import type { ChapterFailure } from "./probe";

/** What tells one image list from another: places, versions and sizes. */
export const pagesSignature = (pages: readonly ReaderPage[] | undefined) =>
  (pages ?? [])
    .map(
      (page) =>
        `${page.number}:${page.page ?? ""}:${page.version ?? ""}:` +
        `${page.width ?? ""}x${page.height ?? ""}`,
    )
    .join(",");

interface Options {
  pages: readonly ReaderPage[] | undefined;
  /** Asks the server for the image list again. */
  refetch: () => Promise<{ data?: readonly ReaderPage[] }>;
  /** Draws the strip again from the list now cached. */
  reload: () => void;
}

/**
 * The chapter failures the strip reports, with one recovery: an image that
 * answers 404 means the chapter changed on the server (api 2's tiles carry
 * the chapter's version, and a replaced chapter has a new one). The image
 * list is asked again once; a different list reloads the strip, the same one
 * (or none) leaves the chapter as changed, for the user's own reload.
 */
export const useChapterRecovery = ({ pages, refetch, reload }: Options) => {
  const [failure, setFailure] = useState<ChapterFailure | null>(null);
  const [recovering, setRecovering] = useState(false);
  const busy = useRef(false);
  const tried = useRef(false);
  const latest = useRef({ pages, refetch, reload });
  latest.current = { pages, refetch, reload };

  const report = useCallback((next: ChapterFailure) => {
    if (busy.current) return;
    if (next !== "chapter_changed" || tried.current) {
      setFailure(next);
      return;
    }
    tried.current = true;
    busy.current = true;
    setRecovering(true);
    const before = pagesSignature(latest.current.pages);
    void latest.current
      .refetch()
      .then(
        ({ data }) => {
          if (data && data.length > 0 && pagesSignature(data) !== before) {
            // A new chapter may change again later: try once more then.
            tried.current = false;
            setFailure(null);
            latest.current.reload();
          } else {
            setFailure("chapter_changed");
          }
        },
        () => setFailure("chapter_changed"),
      )
      .finally(() => {
        busy.current = false;
        setRecovering(false);
      });
  }, []);

  /** The user's own reload: the next 404 is recovered again. */
  const clear = useCallback(() => {
    tried.current = false;
    setFailure(null);
  }, []);

  return { failure, recovering, report, clear };
};
