import { useCallback, useEffect, useState } from "react";
import { perfStep } from "@/utils/perf/trace";
import type { PageLoader } from "./pageLoader";
import { pageRetryDelay } from "./pages";
import {
  type ChapterFailure,
  isChapterFailure,
  type PageFailure,
} from "./probe";

/** A file that downloads fine but never decodes would otherwise loop. */
const DRAW_FAILURES_MAX = 2;

export type PageStatus = "loading" | "ready" | "waiting" | "gave_up";

/** Fetches a page's image, asks why when it fails, and tries again. */
export const usePageLoad = ({
  uri,
  localUri,
  loader,
  probe,
  retryEpoch,
  onChapterFailure,
}: {
  uri: string;
  /** The page's downloaded file, drawn instead of fetching `uri`. */
  localUri?: string;
  loader: PageLoader;
  probe: (uri: string) => Promise<PageFailure>;
  /** Bumped on foreground, reconnect and a new session: failed pages retry. */
  retryEpoch: number;
  onChapterFailure: (failure: ChapterFailure) => void;
}) => {
  const [status, setStatus] = useState<PageStatus>("loading");
  const [attempt, setAttempt] = useState(0);
  /** Bumped by a tap on "Retry" and by an image that failed to draw. */
  const [manual, setManual] = useState(0);
  const [drawFailures, setDrawFailures] = useState(0);

  useEffect(() => {
    if (localUri) {
      setStatus("ready");
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setStatus((current) => (current === "ready" ? current : "loading"));

    const fail = async () => {
      const failure = await probe(uri);
      if (cancelled) return;
      if (isChapterFailure(failure)) {
        setStatus("gave_up");
        onChapterFailure(failure.kind);
        return;
      }
      // The access state takes over the screen; a new session bumps the epoch.
      if (failure.kind === "session") {
        setStatus("waiting");
        return;
      }
      const delay = pageRetryDelay(attempt);
      if (delay === undefined) {
        setStatus("gave_up");
        return;
      }
      setStatus("waiting");
      timer = setTimeout(
        () => setAttempt((value) => value + 1),
        Math.max(delay, failure.retryAfterMs ?? 0),
      );
    };

    void loader.load(uri, "high").then((result) => {
      if (cancelled) return;
      if (result === "cached") {
        perfStep("reader.firstPage", "pageCached");
        setStatus("ready");
      } else if (result === "failed") void fail();
      // "dropped": the app went to the background; the epoch brings it back.
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // The callbacks are stable; `attempt`, `manual` and the epoch re-run it.
  }, [uri, localUri, attempt, manual, retryEpoch, loader]);

  const retry = () => {
    setAttempt(0);
    setDrawFailures(0);
    setManual((value) => value + 1);
  };

  /** For an image that did not draw. */
  const drawFailed = useCallback(() => {
    loader.forget(uri);
    if (drawFailures >= DRAW_FAILURES_MAX) {
      setStatus("gave_up");
      return;
    }
    setDrawFailures((value) => value + 1);
    setStatus("loading");
    setManual((value) => value + 1);
  }, [loader, uri, drawFailures]);

  return { status, retry, drawFailed };
};
