import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  type ViewStyle,
} from "react-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { aspect, layout } from "@/design/space";
import { ResultRow, ResultSeparator } from "@/features/search/ResultRow";
import { RequestSlot, StatusPill } from "@/features/search/StatusPill";
import { spoken } from "@/utils/media/format";
import type { SourceState } from "./api";
import type { ManhwaRequestTarget } from "./ManhwaRequestSheet";
import { PILL_TONE } from "./state";
import { useManhwaAdd } from "./useManhwaAdd";

/** Catalogue results for the search text, each with Request or its standing. */
export function ManhwaAddSection({
  query,
  first,
  onOpen,
}: {
  query: string;
  first: boolean;
  onOpen: (target: ManhwaRequestTarget) => void;
}) {
  const { t } = useTranslation();
  const { rows, message, progress } = useManhwaAdd(query);

  return (
    <View>
      <SectionHeader
        title={t("adafin.manhwa_requests.add_title")}
        caption={t("adafin.manhwa_requests.add_caption")}
        first={first}
      />
      {rows.map(({ title, standing, status, detail, cover }, index) => (
        <View key={title.id}>
          {index > 0 ? <ResultSeparator /> : null}
          <ResultRow
            title={title.title}
            detail={detail}
            icon='manhwa'
            image={{ ...cover, aspect: aspect.poster, fit: "fill" }}
            onPress={() => onOpen(title)}
            trailing={
              <RequestSlot requested={standing.state !== "none"}>
                {standing.state === "none" ? (
                  <Button
                    variant='soft'
                    icon='add'
                    label={t("adafin.search.request")}
                    onPress={() => onOpen(title)}
                    accessibilityLabel={t("adafin.search.request_title", {
                      title: title.title,
                    })}
                  />
                ) : (
                  <StatusPill
                    state={PILL_TONE[standing.state]}
                    label={status}
                  />
                )}
              </RequestSlot>
            }
            accessibilityLabel={spoken(title.title, detail, status)}
          />
        </View>
      ))}
      {message ? (
        <TideText variant='secondary' color='text2' style={styles.note}>
          {message}
        </TideText>
      ) : null}
      {progress.length > 0 ? <SourceProgress states={progress} /> : null}
    </View>
  );
}

const DOT_ORDER: SourceState[] = ["done", "loading", "failed"];

/**
 * The search's progress, read out as it changes. With more than one part to
 * search, one mark each, answered first, then still searching, then failed, so
 * a mark changes only from one kind to the next: a filled dot, a ring, a dash.
 */
export function SourceProgress({ states }: { states: SourceState[] }) {
  const { t } = useTranslation();
  const count = (kind: SourceState) =>
    states.filter((state) => state === kind).length;
  const failed = count("failed");
  const text = t("adafin.manhwa_requests.still_searching");
  const label = failed
    ? `${text} ${t("adafin.manhwa_requests.some_failed")}`
    : text;
  useAnnounced(label);
  // One part alone needs no marks: the text says it all.
  const marks =
    states.length > 1
      ? DOT_ORDER.flatMap((kind) =>
          Array.from({ length: count(kind) }, () => kind),
        )
      : [];
  return (
    <View
      style={styles.progress}
      accessible
      accessibilityLabel={label}
      accessibilityLiveRegion='polite'
    >
      <ActivityIndicator size='small' color={tide.text3} />
      <TideText variant='secondary' color='text2' style={styles.progressText}>
        {text}
      </TideText>
      <View style={styles.dots}>
        {marks.map((state, index) => (
          <View
            // Marks keep their place: they only ever turn from one kind to the next.
            key={index}
            testID={`source-${state}`}
            style={DOT_STYLE[state]}
          />
        ))}
      </View>
    </View>
  );
}

/**
 * iOS has no live regions: VoiceOver hears a changed label, at most every few
 * seconds while the search goes on.
 */
const useAnnounced = (label: string) => {
  const last = useRef(0);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const now = Date.now();
    if (now - last.current < SOURCE_ANNOUNCE_MS) return;
    last.current = now;
    AccessibilityInfo.announceForAccessibility(label);
  }, [label]);
};

const DOT_SIZE = 6;
/** The least time between two VoiceOver readings of the search's progress. */
const SOURCE_ANNOUNCE_MS = 3_000;

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 10,
  },
  progressText: { flexShrink: 1 },
  dots: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginLeft: "auto",
  },
  done: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    backgroundColor: tide.accentText,
  },
  loading: {
    width: DOT_SIZE,
    height: DOT_SIZE,
    borderRadius: DOT_SIZE / 2,
    borderWidth: 1,
    borderColor: tide.text3,
  },
  failed: {
    width: DOT_SIZE,
    height: 2,
    borderRadius: 1,
    backgroundColor: tide.text3,
  },
});

const DOT_STYLE: Record<SourceState, ViewStyle> = {
  done: styles.done,
  loading: styles.loading,
  failed: styles.failed,
};
