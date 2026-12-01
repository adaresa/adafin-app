import type { TFunction } from "i18next";
import { clampFraction } from "@/adafin/media/cardModel";

/** The states of one unit's download (design brief §4.5). */
export type DownloadStatus =
  | "none"
  | "queued"
  | "downloading"
  | "done"
  | "waitingForWifi"
  | "failed";

/** What VoiceOver reads for each state; the value is always an object. */
export const downloadAccessibility = (
  t: TFunction,
  status: DownloadStatus,
  progress = 0,
): { label: string; value: { text: string }; hint?: string } => {
  const percent = Math.round(clampFraction(progress) * 100);
  switch (status) {
    case "none":
      return { label: t("adafin.design.download"), value: { text: "" } };
    case "queued":
      return {
        label: t("adafin.design.download_queued"),
        value: { text: "" },
        hint: t("adafin.design.download_hint_cancel"),
      };
    case "downloading":
      return {
        label: t("adafin.design.download_progress", { percent }),
        value: { text: t("adafin.design.progress_value", { percent }) },
        hint: t("adafin.design.download_hint_cancel"),
      };
    case "done":
      return { label: t("adafin.design.download_done"), value: { text: "" } };
    case "waitingForWifi":
      return {
        label: t("adafin.design.download_waiting_wifi"),
        value: { text: "" },
        hint: t("adafin.design.download_hint_cancel"),
      };
    case "failed":
      return { label: t("adafin.design.download_failed"), value: { text: "" } };
  }
};
