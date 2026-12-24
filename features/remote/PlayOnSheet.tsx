import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { toast } from "sonner-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
import { TideText } from "@/design/components/TideText";
import { space } from "@/design/space";
import { closedTvsAtom, plainName } from "@/features/tvLink/closedTvs";
import { OpenTvSheet } from "@/features/tvLink/OpenTvSheet";
import {
  CastState,
  connectToCastDevice,
  disconnectRemoteTarget,
  showExpandedControls,
  useCastDevice,
  useCastDevices,
  useCastMediaStatus,
  useCastState,
} from "@/modules/mpv-player/src/cast";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { readLocalPlayback } from "./localPlayback";
import {
  chosenDeviceAtom,
  chosenDeviceIdAtom,
  playDevicesAtom,
} from "./playDevices";
import { thisDeviceName } from "./thisDeviceName";
import { useChooseDevice } from "./useChooseDevice";

/** Where videos play from now on, for the global modal. One that plays here moves along. */
export function PlayOnSheet() {
  const { t } = useTranslation();
  const { hideModal, showModal } = useGlobalModal();
  const devices = useAtomValue(playDevicesAtom);
  const closedTvs = useAtomValue(closedTvsAtom);
  const chosen = useAtomValue(chosenDeviceAtom);
  const setChosen = useSetAtom(chosenDeviceIdAtom);
  const casting = useCastState() === CastState.CONNECTED;
  const castDevice = useCastDevice();
  const castStatus = useCastMediaStatus();
  const choose = useChooseDevice();
  // The app on a TV does more than its Chromecast: one line for both.
  // A Chromecast can't take over what plays here.
  const playsHere = readLocalPlayback() !== null;
  const receivers = useCastDevices().filter(
    ({ friendlyName, videoOut }) =>
      videoOut &&
      !playsHere &&
      !devices.some(({ name, adafin }) => adafin && name === friendlyName) &&
      !closedTvs.some(({ name }) => plainName(name) === friendlyName),
  );

  const cast = async (deviceId: string) => {
    hideModal();
    setChosen(null);
    if (casting && castDevice?.deviceId === deviceId) {
      if (castStatus?.currentItemId) void showExpandedControls();
      return;
    }
    if (!(await connectToCastDevice(deviceId)))
      toast.error(t("common.something_went_wrong"));
  };

  return (
    <SheetScrollView>
      <MenuTitle>{t("play_on.title")}</MenuTitle>
      <MenuRow
        label={t("play_on.this_device", { device: thisDeviceName(t) })}
        selected={!chosen && !casting}
        onPress={() => {
          setChosen(null);
          // Play would still go to the Chromecast.
          if (casting) void disconnectRemoteTarget();
          hideModal();
        }}
      />
      {devices.map((device) => (
        <MenuRow
          key={device.sessionId}
          label={device.name}
          selected={device.sessionId === chosen?.sessionId}
          onPress={() => choose(device)}
        />
      ))}
      {closedTvs.map((tv) => (
        <MenuRow
          key={tv.id}
          label={tv.name}
          details={[t("play_on.opens")]}
          selected={false}
          onPress={() => showModal(<OpenTvSheet tv={tv} />)}
        />
      ))}
      {receivers.map(({ deviceId, friendlyName }) => (
        <MenuRow
          key={deviceId}
          label={friendlyName}
          details={["Chromecast"]}
          selected={!chosen && castDevice?.deviceId === deviceId}
          onPress={() => void cast(deviceId)}
        />
      ))}
      {closedTvs.length || devices.some(({ adafin }) => adafin) ? null : (
        <TideText variant='secondary' color='text2' style={styles.note}>
          {t("home.sessions.no_other_devices")}
        </TideText>
      )}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  note: {
    paddingHorizontal: space.xs,
    paddingTop: space.s,
    paddingBottom: space.m,
  },
});
