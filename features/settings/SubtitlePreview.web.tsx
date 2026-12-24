import { Asset } from "expo-asset";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { captionStyle } from "@/features/player/web/captionStyle";
import { useSettings } from "@/utils/atoms/settings";
import css from "./SubtitlePreview.module.css";

const SAMPLE = Asset.fromModule(require("@/assets/sample_subtitled.mp4")).uri;
const VIDEO_ASPECT = 16 / 9;

/** A line of subtitles as the browser's player draws it, over a moving picture. */
export function SubtitlePreview() {
  const { t } = useTranslation();
  const { settings } = useSettings();
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={frame} className={css.frame}>
      <video src={SAMPLE} autoPlay muted loop playsInline aria-hidden />
      <p>
        <span style={captionStyle(settings, width / VIDEO_ASPECT)}>
          {t("home.settings.subtitles.preview_text")}
        </span>
      </p>
    </div>
  );
}
