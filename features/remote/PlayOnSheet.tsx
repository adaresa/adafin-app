import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet } from "react-native";
import { toast } from "sonner-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
import { TideText } from "@/design/components/TideText";
import { space } from "@/design/space";
import { closedTvsAtom } from "@/features/tvLink/closedTvs";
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
import { dropCastWait } from "./castWait";
import { readLocalPlayback } from "./localPlayback";
import {
  chosenDeviceAtom,
  chosenDeviceIdAtom,
  playDevicesAtom,
} from "./playDevices";
import { type PlayTarget, playTargetsFrom } from "./playTargets";
import { thisDeviceName } from "./thisDeviceName";
import { useChooseDevice } from "./useChooseDevice";

/** Where videos play from now on, for the global modal. One that plays here moves along. */
export function PlayOnSheet({
  onPick,
}: {
  /** For one video from a menu, which this phone plays anyway: gets what was picked, and closes the sheet. */
  onPick?: (target: PlayTarget) => void;
}) {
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
  const receivers = useCastDevices();
  const targets = playTargetsFrom(
    devices,
    closedTvs,
    // A Chromecast can't take over what plays here.
    !onPick && readLocalPlayback() ? [] : receivers,
  );

  const cast = async (deviceId: string) => {
    dropCastWait();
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
      {onPick ? null : (
        <MenuRow
          label={t("play_on.this_device", { device: thisDeviceName(t) })}
          selected={!chosen && !casting}
          onPress={() => {
            dropCastWait();
            setChosen(null);
            // Play would still go to the Chromecast.
            if (casting) void disconnectRemoteTarget();
            hideModal();
          }}
        />
      )}
      {targets.map((target) => {
        if (target.kind === "open") {
          const { device } = target;
          return (
            <MenuRow
              key={device.sessionId}
              label={device.name}
              selected={device.sessionId === chosen?.sessionId}
              onPress={() => (onPick ? onPick(target) : choose(device))}
            />
          );
        }
        if (target.kind === "closed") {
          const { tv } = target;
          return (
            <MenuRow
              key={tv.id}
              label={tv.name}
              details={[t("play_on.opens")]}
              selected={false}
              onPress={() =>
                onPick ? onPick(target) : showModal(<OpenTvSheet tv={tv} />)
              }
            />
          );
        }
        const { deviceId, friendlyName } = target.receiver;
        return (
          <MenuRow
            key={deviceId}
            label={friendlyName}
            details={["Chromecast"]}
            selected={!chosen && castDevice?.deviceId === deviceId}
            onPress={() => (onPick ? onPick(target) : void cast(deviceId))}
          />
        );
      })}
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
