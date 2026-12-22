import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { toast } from "sonner-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { layout, radii, sizes } from "@/design/space";
import type { MediaRequest } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";

/** Someone's request that waits for this person's approval. */
export function PendingRequest({
  request,
  onAnswered,
}: {
  request: MediaRequest;
  /** Reads the request again. */
  onAnswered: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { seerrApi } = useSeerr();
  const [busy, setBusy] = useState(false);
  const by = request.requestedBy;

  const answer = async (approve: boolean) => {
    if (!seerrApi) return;
    setBusy(true);
    try {
      if (approve) await seerrApi.approveRequest(request.id);
      else await seerrApi.declineRequest(request.id);
      toast.success(
        approve
          ? t("seerr.toasts.request_approved")
          : t("seerr.toasts.request_declined"),
      );
      // Waited for, so an answered request cannot be answered again.
      await onAnswered().catch(() => {});
    } catch (error) {
      toast.error(
        approve
          ? t("seerr.toasts.failed_to_approve_request")
          : t("seerr.toasts.failed_to_decline_request"),
      );
      console.error("Failed to answer a request:", error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.card}>
      <TideText variant='rowTitle'>
        {t("seerr.requested_by", {
          user:
            by?.displayName ||
            by?.username ||
            by?.jellyfinUsername ||
            t("seerr.unknown_user"),
        })}
      </TideText>
      <View style={styles.buttons}>
        <Button
          variant='soft'
          icon='check'
          label={t("seerr.approve")}
          disabled={busy}
          onPress={() => void answer(true)}
          style={styles.button}
        />
        <Button
          variant='secondary'
          icon='close'
          label={t("seerr.decline")}
          disabled={busy}
          onPress={() => void answer(false)}
          style={styles.button}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: layout.screenMargin,
    marginTop: 18,
    padding: 14,
    gap: 12,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  buttons: { flexDirection: "row", gap: 10 },
  button: { flex: 1, minHeight: sizes.minTarget },
});
