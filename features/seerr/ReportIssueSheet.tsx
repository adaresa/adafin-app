import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetTextInput,
} from "@gorhom/bottom-sheet";
import { type RefObject, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, ScrollView, StyleSheet, View } from "react-native";
import { SheetView } from "@/components/common/SheetContent";
import { SheetModal } from "@/components/common/SheetModal";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { Chip } from "@/design/components/Chip";
import { TideText } from "@/design/components/TideText";
import { layout, radii } from "@/design/space";
import { type } from "@/design/type";
import { IssueType, IssueTypeName } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { writeErrorLog } from "@/utils/log";
import { createSubmission } from "@/utils/submission";

/** Seerr's own limit on an issue's text. */
const MAX_LENGTH = 254;
// Seerr's own order, "Other" last.
const TYPES = Object.entries(IssueTypeName);

/** Tells the server's owner what is wrong with a title in the library. */
export function ReportIssueSheet({
  sheetRef,
  title,
  mediaId,
}: {
  sheetRef: RefObject<BottomSheetModal | null>;
  title: string;
  /** Seerr's id for the title; absent, there is nothing to file it against. */
  mediaId: number | undefined;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const [issue, setIssue] = useState<string>();
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const submission = useRef(createSubmission()).current;
  const ready = Boolean(message.trim() && mediaId !== undefined);

  const send = async () => {
    if (!seerrApi || !ready || mediaId === undefined) return;
    // A second tap while the first is on its way would file the issue twice.
    if (!submission.start()) return;
    Keyboard.dismiss();
    setSending(true);
    setFailed(false);
    try {
      await seerrApi.submitIssue(
        mediaId,
        // The kinds only help the owner: the words are what counts.
        issue ? (Number(issue) as IssueType) : IssueType.OTHER,
        message.trim(),
      );
      setIssue(undefined);
      setMessage("");
      sheetRef.current?.close();
    } catch (error) {
      writeErrorLog("Seerr submitIssue failed", String(error));
      setFailed(true);
    } finally {
      submission.finish();
      setSending(false);
    }
  };

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
  );

  return (
    <SheetModal
      ref={sheetRef}
      enableDynamicSizing
      handleIndicatorStyle={{ backgroundColor: tide.text3 }}
      backgroundStyle={{ backgroundColor: tide.sheet }}
      backdropComponent={renderBackdrop}
      // Without gorhom's adjustResize: Android draws the app under the keyboard
      // instead of resizing it, and the sheet stayed behind.
      keyboardBehavior='interactive'
      keyboardBlurBehavior='restore'
      stackBehavior='push'
      onDismiss={() => setFailed(false)}
    >
      <SheetView style={styles.content}>
        <View style={styles.titles}>
          <TideText variant='sectionTitle' accessibilityRole='header'>
            {t("seerr.whats_wrong")}
          </TideText>
          <TideText variant='bodySmall' color='text2'>
            {title}
          </TideText>
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps='handled'
          style={styles.typesScroll}
          contentContainerStyle={styles.types}
          accessibilityLabel={t("seerr.issue_type")}
        >
          {TYPES.map(([value, name]) => (
            <Chip
              key={value}
              label={name}
              selected={issue === value}
              onPress={() => setIssue(value)}
            />
          ))}
        </ScrollView>
        <BottomSheetTextInput
          multiline
          maxLength={MAX_LENGTH}
          style={styles.input}
          placeholder={t("seerr.issue_details")}
          accessibilityLabel={t("seerr.issue_details")}
          placeholderTextColor={tide.text2}
          selectionColor={tide.accentText}
          // Multiline input inside a portal:
          // https://github.com/callstack/react-native-paper/issues/1668
          defaultValue={message}
          onChangeText={setMessage}
        />
        {failed ? (
          <TideText
            variant='secondary'
            color='danger'
            accessibilityLiveRegion='polite'
          >
            {t("seerr.issue_send_failed")}
          </TideText>
        ) : null}
        <Button
          label={t("seerr.submit_button")}
          onPress={() => void send()}
          disabled={!ready || sending}
        />
      </SheetView>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  content: { gap: 16, paddingTop: 8 },
  titles: { gap: 4 },
  typesScroll: { marginHorizontal: -layout.screenMargin, flexGrow: 0 },
  types: { gap: layout.chipGap, paddingHorizontal: layout.screenMargin },
  input: {
    ...type.body,
    lineHeight: undefined,
    minHeight: 104,
    padding: 14,
    borderRadius: radii.group,
    backgroundColor: tide.surface2,
    color: tide.text,
    textAlignVertical: "top",
  },
});
