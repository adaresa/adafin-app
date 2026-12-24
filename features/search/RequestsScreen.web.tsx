import { Stack } from "expo-router";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/design/components/Button";
import { EmptyState } from "@/design/components/EmptyState";
import { ManhwaRequestRow } from "@/features/manhwa/requests/ManhwaRequestRow";
import { useManhwaRequestSheet } from "@/features/manhwa/requests/ManhwaRequestSheet";
import { SEARCH_HREF } from "@/features/shell/routes";
import { usePageTitle } from "@/features/shell/usePageTitle";
import useRouter from "@/hooks/useAppRouter";
import { RequestRow } from "./RequestRow";
import css from "./RequestsScreen.module.css";
import rowCss from "./ResultRow.module.css";
import { REQUESTS_CAPTION, REQUESTS_EMPTY_MESSAGE } from "./requestsText";
import { searchManhwaSeriesHref } from "./routes";
import { useRequestSheet } from "./useRequestSheet";
import { useYourRequests } from "./useYourRequests";

const SKELETON_ROWS = 6;

/** Everything the user asked for, in a browser. */
export function RequestsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { open: openSheet, sheet } = useRequestSheet();
  const manhwaSheet = useManhwaRequestSheet();
  const requests = useYourRequests(true);
  const { entries: rows, kinds, hasNextPage, isFetchingNextPage } = requests;
  const title = t("adafin.search.your_requests");
  usePageTitle(title);

  const end = useRef<HTMLDivElement>(null);
  const loadMore = useRef(requests.fetchNextPage);
  loadMore.current = requests.fetchNextPage;
  useEffect(() => {
    if (!hasNextPage || isFetchingNextPage || !end.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMore.current();
    });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage]);

  const search = {
    label: t("adafin.search.find_something"),
    onPress: () => router.navigate(SEARCH_HREF),
  };
  const retry = {
    label: t("adafin.search.retry"),
    onPress: () => void requests.refetch(),
  };
  const empty = !kinds
    ? {
        title: t("adafin.search.requests_unavailable_title"),
        message: t("adafin.search.requests_unavailable_message"),
      }
    : requests.failed
      ? { title: t("adafin.search.requests_failed"), action: retry }
      : {
          title: t("adafin.search.requests_empty_title"),
          message: t(REQUESTS_EMPTY_MESSAGE[kinds]),
          action: search,
        };

  return (
    <div className={css.page}>
      <Stack.Screen options={{ headerShown: false }} />
      <h1 className={css.title}>{title}</h1>
      {kinds && rows.length > 0 ? (
        <>
          <p className={css.caption}>{t(REQUESTS_CAPTION[kinds])}</p>
          {requests.seerrFailed ? (
            <div className={css.notice} role='status'>
              <span>{t("adafin.search.requests_seerr_failed")}</span>
              <Button variant='secondary' {...retry} />
            </div>
          ) : null}
          <div className={`${rowCss.rows} ${css.rows}`}>
            {rows.map((entry) =>
              entry.kind === "seerr" ? (
                <RequestRow
                  key={entry.key}
                  request={entry.request}
                  onOpen={openSheet}
                />
              ) : (
                <ManhwaRequestRow
                  key={entry.key}
                  request={entry.request}
                  onOpen={manhwaSheet.open}
                  onOpenSeries={(id) => router.push(searchManhwaSeriesHref(id))}
                />
              ),
            )}
          </div>
        </>
      ) : kinds && requests.pending ? (
        <div className={`${rowCss.rows} ${css.rows}`} aria-hidden>
          {Array.from({ length: SKELETON_ROWS }, (_, index) => (
            <span key={index} className={rowCss.block} />
          ))}
        </div>
      ) : (
        <div className={css.centre}>
          <EmptyState {...empty} />
        </div>
      )}
      <div ref={end} />
      {sheet}
      {manhwaSheet.sheet}
    </div>
  );
}
