import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Colors } from "@/constants/Colors";
import {
  CastState,
  showCastDialog,
  showExpandedControls,
  startCastDiscovery,
  useCastMediaStatus,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { writeErrorLog } from "@/utils/log";
import { HeaderButton, type HeaderButtonProps } from "./common/HeaderButton";
import { HeaderIcon } from "./common/HeaderIcon";

type Props = Omit<HeaderButtonProps, "onPress" | "children">;

/** Header cast button; `HeaderButtonGroup` owns its spacing, so no margins here. */
export function Chromecast(props: Props) {
  const { t } = useTranslation();
  const mediaStatus = useCastMediaStatus();
  const connected = useCastState() === CastState.CONNECTED;

  useEffect(() => {
    startCastDiscovery().catch((error) => {
      writeErrorLog("Chromecast discovery failed to start", error);
    });
  }, []);

  return (
    <HeaderButton
      accessibilityRole='button'
      accessibilityLabel={t("accessibility.cast_button")}
      // Always a value: Android clears the whole content description once it turns
      // undefined. Android joins name and value, so flows match the name as a prefix.
      accessibilityValue={{
        text: connected
          ? t("accessibility.cast_connected")
          : t("accessibility.cast_not_connected"),
      }}
      onPress={() => {
        if (mediaStatus?.currentItemId) showExpandedControls();
        else showCastDialog();
      }}
      {...props}
    >
      <HeaderIcon
        name={connected ? "castConnected" : "cast"}
        tintColor={connected ? Colors.primary : undefined}
      />
    </HeaderButton>
  );
}
