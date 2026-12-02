import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { Button } from "@/adafin/design/components/Button";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { Wave } from "@/adafin/design/components/Wave";
import { layout, radii } from "@/adafin/design/space";
import type { Chapter } from "@/adafin/manhwa/api/chapters";
import type { ChapterEnd } from "./chapterEnd";

/** The card's widest, on an iPad or a phone turned sideways. */
const CARD_MAX_WIDTH = 440;
const WAVE_WIDTH = 72;

export interface EndOfChapterProps {
  end: ChapterEnd;
  /** The number of the chapter just read, when the list had it. */
  number?: string;
  seriesTitle?: string;
  /** Room for the bottom bar and the home indicator. */
  bottomInset: number;
  onNext: (chapter: Chapter) => void;
  onBack: () => void;
}

/**
 * The end of a chapter (design brief §4.6, M14), below its last page: the
 * next chapter on a card, with its number and whether it is on the device,
 * or "You're caught up" with the wave mark. Offline, past the last
 * downloaded chapter, it says so rather than "caught up": the server may
 * have more. Going on is the reader's own chapter change, so progress is
 * written first, as before.
 */
export function EndOfChapter({
  end,
  number,
  seriesTitle,
  bottomInset,
  onNext,
  onBack,
}: EndOfChapterProps) {
  const { t } = useTranslation();
  const backLabel = t("adafin.reader.back_to_title", {
    title: seriesTitle ?? t("adafin.manhwa.library"),
  });

  return (
    <View style={[styles.end, { paddingBottom: bottomInset }]}>
      {number ? (
        <TideText
          variant='eyebrow'
          color='text3'
          style={styles.eyebrow}
          accessibilityRole='header'
        >
          {t("adafin.reader.chapter_end", { number })}
        </TideText>
      ) : null}

      {end.kind === "next" ? (
        <View style={styles.card}>
          <TideText variant='eyebrow' color='accentText'>
            {t("adafin.reader.next_chapter")}
          </TideText>
          <TideText variant='sectionTitle' style={styles.cardTitle}>
            {t("adafin.manhwa.chapter_number", { number: end.chapter.number })}
          </TideText>
          <View style={styles.meta}>
            {end.chapter.pagesCount > 0 ? (
              <TideText variant='secondary' color='text2' tabular>
                {t("adafin.media.pages_count", {
                  count: end.chapter.pagesCount,
                })}
                {" ·"}
              </TideText>
            ) : null}
            {end.downloaded ? (
              <>
                <TideIcon name='check' size={12} color={tide.accentText} />
                <TideText variant='secondary' color='accentText'>
                  {t("adafin.media.downloaded")}
                </TideText>
              </>
            ) : (
              <TideText variant='secondary' color='text2'>
                {t("adafin.reader.not_downloaded")}
              </TideText>
            )}
          </View>
          <Button
            label={t("adafin.reader.read_chapter", {
              number: end.chapter.number,
            })}
            icon='read'
            onPress={() => onNext(end.chapter)}
            style={styles.primary}
          />
        </View>
      ) : null}

      {end.kind === "caught_up" || end.kind === "end_of_downloads" ? (
        <View style={styles.caughtUp}>
          {end.kind === "end_of_downloads" ? (
            <TideIcon name='offline' size={24} color={tide.text3} />
          ) : null}
          <Wave width={WAVE_WIDTH} />
          <TideText
            variant='sectionTitle'
            accessibilityRole='header'
            style={styles.centerText}
          >
            {end.kind === "caught_up"
              ? t("adafin.reader.caught_up_title")
              : t("adafin.reader.end_of_downloads_title")}
          </TideText>
          <TideText
            variant='bodySmall'
            color='text2'
            style={[styles.centerText, styles.message]}
          >
            {end.kind === "caught_up"
              ? t("adafin.reader.caught_up_message")
              : t("adafin.reader.end_of_downloads_message")}
          </TideText>
        </View>
      ) : null}

      <Button
        label={backLabel}
        variant={end.kind === "next" ? "secondary" : "quiet"}
        onPress={onBack}
        style={end.kind === "next" ? styles.back : styles.backWide}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  end: {
    alignItems: "center",
    paddingHorizontal: layout.screenMargin,
    paddingTop: 40,
    backgroundColor: tide.reader,
  },
  eyebrow: { marginBottom: 14 },
  card: {
    maxWidth: CARD_MAX_WIDTH,
    width: "100%",
    padding: 18,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: tide.line,
  },
  cardTitle: { marginTop: 6 },
  meta: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  primary: { marginTop: 18 },
  caughtUp: {
    alignItems: "center",
    gap: 10,
    maxWidth: CARD_MAX_WIDTH,
    paddingVertical: 8,
  },
  centerText: { textAlign: "center" },
  message: { marginTop: -2 },
  back: { alignSelf: "center", marginTop: 16 },
  backWide: {
    maxWidth: CARD_MAX_WIDTH,
    width: "100%",
    marginTop: 22,
  },
});
