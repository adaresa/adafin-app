import { memo, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { Loader } from "@/components/Loader";
import { Neutral } from "@/features/manhwa/library/styles";
import { perfEnd } from "@/utils/perf/trace";
import type { PageLoader } from "./pageLoader";
import { type ReaderPage, sourcePage, statusTops } from "./pages";
import type { ChapterFailure, PageFailure } from "./probe";
import { usePageLoad } from "./usePageLoad";

const styles = StyleSheet.create({
  status: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 12,
  },
  number: { color: Neutral.n500, fontSize: 14 },
  failed: { color: Neutral.n300, fontSize: 15, textAlign: "center" },
  retry: {
    minHeight: 44,
    minWidth: 44,
    paddingHorizontal: 20,
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: Neutral.n800,
  },
  retryText: { fontSize: 15, fontWeight: "600" },
});

interface Props {
  page: ReaderPage;
  /** The chapter's source pages, for the label. */
  count: number;
  uri: string;
  /** The page's downloaded file, drawn instead of fetching `uri`. */
  localUri?: string;
  width: number;
  height: number;
  viewportHeight: number;
  loader: PageLoader;
  /** Undefined without a session. */
  imageHeaders: (uri: string) => Record<string, string> | undefined;
  probe: (uri: string) => Promise<PageFailure>;
  /** Bumped on foreground, reconnect and a new session: failed pages retry. */
  retryEpoch: number;
  onChapterFailure: (failure: ChapterFailure) => void;
  onMeasured: (page: number, ratio: number) => void;
  onTap: (pageY: number) => void;
}

export const PageView = memo(function PageView({
  page,
  count,
  uri,
  localUri,
  width,
  height,
  viewportHeight,
  loader,
  imageHeaders,
  probe,
  retryEpoch,
  onChapterFailure,
  onMeasured,
  onTap,
}: Props) {
  const { t } = useTranslation();
  const { status, retry, drawFailed } = usePageLoad({
    uri,
    localUri,
    loader,
    probe,
    retryEpoch,
    onChapterFailure,
  });

  // A new source object on every scroll tick could make the image load again.
  const ready = status === "ready";
  const source = useMemo(() => {
    if (localUri) return ready ? { uri: localUri } : undefined;
    const headers = ready ? imageHeaders(uri) : undefined;
    return headers ? { uri, headers } : undefined;
  }, [ready, uri, localUri, imageHeaders, retryEpoch]);

  const tops = useMemo(
    () => statusTops(height, viewportHeight),
    [height, viewportHeight],
  );
  // Only the first copy is read out by screen readers.
  const copyProps = (index: number) =>
    index === 0
      ? {}
      : {
          accessibilityElementsHidden: true,
          importantForAccessibility: "no-hide-descendants" as const,
        };

  return (
    <Pressable
      onPress={(event: GestureResponderEvent) => onTap(event.nativeEvent.pageY)}
      accessible
      accessibilityLabel={t("adafin.reader.page_label", {
        page: sourcePage(page),
        count,
      })}
      accessibilityHint={t("adafin.reader.toggle_hint")}
      style={{ width, height, backgroundColor: "#0a0a0a" }}
    >
      {source ? (
        <Image
          source={source}
          // A downloaded page cached again would double its space.
          cachePolicy={localUri ? "none" : "disk"}
          recyclingKey={localUri ?? uri}
          contentFit='fill'
          allowDownscaling
          style={{ width, height }}
          accessibilityIgnoresInvertColors
          onLoad={(event) => {
            perfEnd("reader.firstPage", {
              page: page.number,
              local: Boolean(localUri),
            });
            const { width: w, height: h } = event.source;
            if (!(page.width && page.height) && w > 0 && h > 0) {
              onMeasured(page.number, h / w);
            }
          }}
          onError={drawFailed}
        />
      ) : null}
      {status === "loading" || status === "waiting"
        ? tops.map((top, index) => (
            <View
              key={top}
              style={[styles.status, { top }]}
              {...copyProps(index)}
            >
              <Loader />
              <Text style={styles.number}>{sourcePage(page)}</Text>
            </View>
          ))
        : null}
      {status === "gave_up"
        ? tops.map((top, index) => (
            <View
              key={top}
              style={[styles.status, { top, paddingHorizontal: 32 }]}
              {...copyProps(index)}
            >
              <Text style={styles.failed}>
                {t("adafin.reader.page_failed", { page: sourcePage(page) })}
              </Text>
              <Pressable
                onPress={retry}
                accessibilityRole='button'
                style={({ pressed }) => [
                  styles.retry,
                  pressed ? { backgroundColor: Neutral.n700 } : null,
                ]}
              >
                <Text style={styles.retryText}>
                  {t("adafin.reader.tap_to_retry")}
                </Text>
              </Pressable>
            </View>
          ))
        : null}
    </Pressable>
  );
});
