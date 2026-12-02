import i18next, { type TFunction } from "i18next";
import en from "@/translations/en.json";
import {
  type DownloadStatus,
  downloadAccessibility,
} from "./downloadAccessibility";

let t: TFunction;
beforeAll(async () => {
  const instance = i18next.createInstance();
  await instance.init({
    lng: "en",
    resources: { en: { translation: en } },
    interpolation: { escapeValue: false },
  });
  t = instance.t;
});

describe("downloadAccessibility", () => {
  test("each state reads what it is", () => {
    const labels = (
      [
        "none",
        "queued",
        "downloading",
        "done",
        "waitingForWifi",
        "failed",
      ] as DownloadStatus[]
    ).map((status) => downloadAccessibility(t, status, 0.62).label);
    expect(labels).toEqual([
      "Download",
      "Queued",
      "Downloading, 62 percent",
      "Downloaded",
      "Waiting for Wi-Fi",
      "Download failed. Retry",
    ]);
  });

  test("the value is an object with a text in every state", () => {
    // An undefined value wipes the label on Android
    // (accessibility-value-undefined-clears-label).
    for (const status of [
      "none",
      "queued",
      "downloading",
      "done",
      "waitingForWifi",
      "failed",
    ] as DownloadStatus[]) {
      expect(downloadAccessibility(t, status).value).toEqual({
        text: expect.any(String),
      });
    }
    expect(downloadAccessibility(t, "downloading", 0.5).value).toEqual({
      text: "50 percent",
    });
  });

  test("a pending download says a tap stops it", () => {
    expect(downloadAccessibility(t, "queued").hint).toBe("Stops the download");
    expect(downloadAccessibility(t, "done").hint).toBeUndefined();
  });

  test("progress is clamped", () => {
    expect(downloadAccessibility(t, "downloading", 1.7).label).toBe(
      "Downloading, 100 percent",
    );
  });
});
