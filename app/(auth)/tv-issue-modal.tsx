import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { TVSettingsTextInput } from "@/components/tv/settings/TVSettingsTextInput";
import { TVOptionRow } from "@/components/tv/TVOptionRow";
import { TVPill } from "@/components/tv/TVPill";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { IssueType, IssueTypeName } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useAndroidKeyboardHeight } from "@/hooks/useAndroidKeyboardHeight";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { tvIssueModalAtom } from "@/utils/atoms/tvIssueModal";
import { writeErrorLog } from "@/utils/log";
import { scaleSize } from "@/utils/scaleSize";

const ISSUE_TYPES = [
  IssueType.VIDEO,
  IssueType.AUDIO,
  IssueType.SUBTITLES,
  IssueType.OTHER,
];

/** The TV's report issue panel: the kind of issue and what is wrong, both required. */
export default function TVIssueModal() {
  const { t } = useTranslation();
  const modalState = useAtomValue(tvIssueModalAtom);
  const { seerrApi } = useSeerr();

  const [issueType, setIssueType] = useState<IssueType>();
  const [message, setMessage] = useState("");
  const { submission, close } = useTVPanelRoute(tvIssueModalAtom);

  // Android TV's keyboard covers the panel instead of making it smaller.
  const keyboard = useAndroidKeyboardHeight();
  const list = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (keyboard > 0) list.current?.scrollToEnd();
  }, [keyboard]);

  const submit = useCallback(async () => {
    if (!modalState || issueType === undefined || !message.trim()) return;
    // A second press while it is on its way would file the issue twice. The
    // button stays as it is: one switched off under the focus loses it.
    if (!submission.start()) return;
    try {
      // submitIssue says "Report sent" itself.
      await seerrApi?.submitIssue(modalState.mediaId, issueType, message);
      if (submission.finish()) close();
    } catch (error) {
      // The response interceptor already reports the failure with its route.
      writeErrorLog("Seerr submitIssue failed", String(error));
      submission.finish();
    }
  }, [modalState, issueType, message, seerrApi, close, submission]);

  if (!modalState) return null;

  return (
    <TVSidePanel title={t("seerr.whats_wrong")} subtitle={modalState.title}>
      <ScrollView
        ref={list}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: scaleSize(64) + keyboard }}
      >
        {ISSUE_TYPES.map((type, index) => (
          <TVOptionRow
            key={type}
            label={IssueTypeName[type]}
            selected={issueType === type}
            hasTVPreferredFocus={index === 0}
            onPress={() => setIssueType(type)}
          />
        ))}
        <View style={styles.message}>
          <TVSettingsTextInput
            label={t("seerr.issue_details")}
            value={message}
            onChangeText={setMessage}
          />
          <TVPill
            look='primary'
            label={t("seerr.submit_button")}
            onPress={() => void submit()}
            disabled={issueType === undefined || !message.trim()}
          />
        </View>
      </ScrollView>
    </TVSidePanel>
  );
}

const styles = StyleSheet.create({
  message: {
    alignItems: "stretch",
    gap: scaleSize(24),
    paddingHorizontal: scaleSize(56),
    paddingTop: scaleSize(28),
  },
});
