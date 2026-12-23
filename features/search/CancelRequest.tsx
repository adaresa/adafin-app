import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { radii, sizes } from "@/design/space";
import type { MediaRequest, MediaType } from "@/features/seerr/types";
import { useCancelRequests } from "@/features/seerr/useCancelRequests";
import { useActionSheet } from "@/hooks/useActionSheet";

/** Takes the user's waiting requests for a title back, once they confirm. */
export function CancelRequest({
  title,
  mediaType,
  tmdbId,
  requests,
}: {
  title: string;
  mediaType: MediaType;
  tmdbId: number;
  /** `cancellableRequests`. */
  requests: readonly MediaRequest[];
}) {
  const { t } = useTranslation();
  const { cancel, busy } = useCancelRequests({ mediaType, tmdbId });
  const { showActionSheetWithOptions } = useActionSheet();
  const [problem, setProblem] = useState<string>();

  const run = async () => {
    setProblem(undefined);
    setProblem(await cancel(requests));
  };

  const confirm = () => {
    const question = t("adafin.search.cancel_request_title");
    const message = t("adafin.search.cancel_request_message", { title });
    const keep = t("adafin.search.cancel_request_keep");
    const cancelRequest = t("adafin.search.cancel_request");

    // Android's own alert is a grey box from outside the app.
    if (Platform.OS === "android") {
      showActionSheetWithOptions(
        {
          title: question,
          message,
          options: [cancelRequest, keep],
          destructiveButtonIndex: 0,
          cancelButtonIndex: 1,
        },
        (index) => {
          if (index === 0) void run();
        },
      );
      return;
    }
    Alert.alert(question, message, [
      { text: keep, style: "cancel" },
      {
        text: cancelRequest,
        style: "destructive",
        onPress: () => void run(),
      },
    ]);
  };

  return (
    <View>
      <PressableScale
        onPress={confirm}
        disabled={busy}
        accessibilityRole='button'
        accessibilityState={{ disabled: busy, busy }}
        style={styles.button}
      >
        <TideText variant='button' color={busy ? "text2" : "danger"}>
          {busy
            ? t("adafin.search.cancelling_request")
            : t("adafin.search.cancel_request")}
        </TideText>
      </PressableScale>
      {problem ? (
        <TideText
          variant='secondary'
          color='danger'
          style={styles.problem}
          accessibilityLiveRegion='polite'
        >
          {problem}
        </TideText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // As wide and tall as the sheet's other buttons, on the quiet fill: a way out, not a footnote.
  button: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: sizes.buttonHeight,
    paddingHorizontal: 20,
    borderRadius: radii.capsule,
    backgroundColor: tide.surface2,
  },
  problem: { textAlign: "center", marginTop: 10 },
});
