import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Platform, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { radii, sizes } from "@/design/space";
import { refusalMessage } from "@/features/seerr/requestFlow";
import type { MediaRequest, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import { useActionSheet } from "@/hooks/useActionSheet";

const isGone = (error: unknown): boolean =>
  (error as { response?: { status?: number } })?.response?.status === 404;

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
  const { seerrApi, refreshAfterRequest } = useSeerr();
  const { showActionSheetWithOptions } = useActionSheet();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  const cancel = async () => {
    if (!seerrApi) return;
    setBusy(true);
    setProblem(undefined);
    try {
      for (const request of requests) {
        await seerrApi.deleteRequest(request.id).catch((error: unknown) => {
          // Deleted elsewhere in the meantime: what was asked for.
          if (!isGone(error)) throw error;
        });
      }
    } catch (error) {
      // Approved in the meantime, most likely: the refresh below shows it.
      const reason = refusalMessage(error);
      setProblem(
        reason
          ? t("adafin.search.cancel_refused", { reason })
          : t("adafin.search.cancel_failed"),
      );
    }
    // Waited for, so the button never comes back for a request that is gone.
    await refreshAfterRequest({ mediaType, mediaId: tmdbId }).catch(() => {});
    setBusy(false);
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
          if (index === 0) void cancel();
        },
      );
      return;
    }
    Alert.alert(question, message, [
      { text: keep, style: "cancel" },
      {
        text: cancelRequest,
        style: "destructive",
        onPress: () => void cancel(),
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
