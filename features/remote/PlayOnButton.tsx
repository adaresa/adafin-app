import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import {
  HeaderButton,
  type HeaderButtonProps,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { tide } from "@/design/colors";
import { useCastOffered } from "@/features/casting/useCastOffered";
import { closedTvsAtom } from "@/features/tvLink/closedTvs";
import { CastState, useCastState } from "@/modules/mpv-player/src/cast";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { PlayOnSheet } from "./PlayOnSheet";
import { chosenDeviceAtom, playDevicesAtom } from "./playDevices";

/** Whether there is anything but this phone to play on. */
export const usePlayOnOffered = (): boolean => {
  const castOffered = useCastOffered();
  const devices = useAtomValue(playDevicesAtom);
  const closedTvs = useAtomValue(closedTvsAtom);
  return castOffered || devices.length > 0 || closedTvs.length > 0;
};

type Props = Omit<HeaderButtonProps, "onPress" | "children">;

/** Picks where videos play: this phone, a TV that has the app, or a Chromecast. */
export function PlayOnButton(props: Props) {
  const { t } = useTranslation();
  const { showModal } = useGlobalModal();
  const chosen = useAtomValue(chosenDeviceAtom);
  const casting = useCastState() === CastState.CONNECTED;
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
      onPress={() => showModal(<PlayOnSheet />)}
      {...props}
    >
      <HeaderIcon
        name={elsewhere ? "castConnected" : "cast"}
        tintColor={elsewhere ? tide.accentText : undefined}
      />
    </HeaderButton>
  );
}
