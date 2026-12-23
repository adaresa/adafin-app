import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import {
  HeaderButton,
  type HeaderButtonProps,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { tide } from "@/design/colors";
import { useCastOffered } from "@/features/casting/useCastOffered";
import {
  CastState,
  showCastDialog,
  showExpandedControls,
  useCastMediaStatus,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { PlayOnSheet } from "./PlayOnSheet";
import { chosenDeviceAtom, playDevicesAtom } from "./playDevices";

/** Whether there is anything but this phone to play on. */
export const usePlayOnOffered = (): boolean => {
  const castOffered = useCastOffered();
  const devices = useAtomValue(playDevicesAtom);
  return castOffered || devices.length > 0;
};

type Props = Omit<HeaderButtonProps, "onPress" | "children">;

/** Picks where videos play: this phone, a TV with the app open, or a Chromecast. */
export function PlayOnButton(props: Props) {
  const { t } = useTranslation();
  const { showModal } = useGlobalModal();
  const chosen = useAtomValue(chosenDeviceAtom);
  const casting = useCastState() === CastState.CONNECTED;
  const castStatus = useCastMediaStatus();
  if (!usePlayOnOffered()) return null;

  const elsewhere = chosen !== null || casting;
  return (
    <HeaderButton
      accessibilityRole='button'
      accessibilityLabel={t("accessibility.cast_button")}
      // Always a value: Android clears the whole content description once it turns undefined.
      accessibilityValue={{
        text: chosen
          ? chosen.name
          : t(
              casting
                ? "accessibility.cast_connected"
                : "accessibility.cast_not_connected",
            ),
      }}
      onPress={() => {
        // A Chromecast in use: its own controls, and its own way to let go.
        if (casting && !chosen) {
          if (castStatus?.currentItemId) void showExpandedControls();
          else void showCastDialog();
          return;
        }
        showModal(<PlayOnSheet />);
      }}
      {...props}
    >
      <HeaderIcon
        name={elsewhere ? "castConnected" : "cast"}
        tintColor={elsewhere ? tide.accentText : undefined}
      />
    </HeaderButton>
  );
}
