import { useCallback, useRef, useState } from "react";
import type { ReaderPage } from "./pages";
import type { ChapterFailure } from "./probe";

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
  refetch: () => Promise<{ data?: readonly ReaderPage[] }>;
  reload: () => void;
}

/**
 * A 404 image means the chapter changed (tiles carry its version): the list
 * is asked again once, and only a different list reloads the strip.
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

  const clear = useCallback(() => {
    tried.current = false;
    setFailure(null);
  }, []);

  return { failure, recovering, report, clear };
};
