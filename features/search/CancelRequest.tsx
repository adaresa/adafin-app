import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";
import { PressableScale } from "@/design/components/PressableScale";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { sizes } from "@/design/space";
import { refusalMessage } from "@/features/seerr/requestFlow";
import type { MediaRequest, MediaType } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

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

  const confirm = () =>
    Alert.alert(
      t("adafin.search.cancel_request_title"),
      t("adafin.search.cancel_request_message", { title }),
      [
        { text: t("adafin.search.cancel_request_keep"), style: "cancel" },
        {
          text: t("adafin.search.cancel_request"),
          style: "destructive",
          onPress: () => void cancel(),
        },
      ],
    );

  return (
    <View>
      <PressableScale
        onPress={confirm}
        disabled={busy}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityState={{ disabled: busy, busy }}
        style={styles.button}
      >
        <TideText variant='secondary' color={busy ? "text3" : "danger"}>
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
  button: {
    alignSelf: "center",
    justifyContent: "center",
    minHeight: sizes.minTarget,
    paddingHorizontal: 16,
  },
  problem: { textAlign: "center" },
});
