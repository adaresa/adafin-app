import {
  type BaseItemDto,
  PlayCommand,
  type SessionInfoDto,
} from "@jellyfin/sdk/lib/generated-client/models";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useAtomValue, useStore } from "jotai";
import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { toast } from "sonner-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
import { TideText } from "@/design/components/TideText";
import { space } from "@/design/space";
import {
  sentToSessionAtom,
  stoppedSessionAtom,
} from "@/features/remote/remoteAtoms";
import { useControllableSessions } from "@/hooks/useSessions";
import { useGlobalModal } from "@/providers/GlobalModalProvider";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { remotePlayTarget } from "@/utils/jellyfin/remotePlayTarget";
import { HeaderIcon } from "./common/HeaderIcon";
import { Loader } from "./Loader";
import { RoundButton } from "./RoundButton";

interface Props extends React.ComponentProps<typeof View> {
  item: BaseItemDto;
  size?: "default" | "large";
}

export const PlayInRemoteSessionButton: React.FC<Props> = ({
  item,
  ...props
}) => {
  const { t } = useTranslation();
  const { showModal } = useGlobalModal();

  return (
    <View {...props}>
      <RoundButton
        onPress={() => showModal(<PlayInRemoteSessionSheet item={item} />)}
        size={props.size}
        accessibilityLabel={t("adafin.detail.menu.remote_session")}
      >
        <HeaderIcon
          name='remoteSession'
          size={props.size === "large" ? undefined : 18}
        />
      </RoundButton>
    </View>
  );
};

/** The server's other devices that take a Play command, for the global modal. */
export function PlayInRemoteSessionSheet({ item }: { item: BaseItemDto }) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;
  const store = useStore();
  const { hideModal } = useGlobalModal();
  const { sessions, isLoading, isError } = useControllableSessions();
  const devices = (sessions ?? []).filter(
    (session) =>
      session.Id &&
      session.SupportsRemoteControl !== false &&
      session.DeviceId !== api?.deviceInfo.id,
  );

  const playOn = async (sessionId: string, device: string) => {
    if (!api || !item.Id) return;
    hideModal();
    try {
      const target = await remotePlayTarget(api, userId, item);
      await getSessionApi(api).play({
        sessionId,
        itemIds: [target.Id ?? item.Id],
        playCommand: PlayCommand.PlayNow,
        // Not every app looks up where the viewer was.
        startPositionTicks: target.UserData?.PlaybackPositionTicks || undefined,
      });
      // The remote comes up for it as soon as it plays.
      store.set(sentToSessionAtom, sessionId);
      store.set(stoppedSessionAtom, null);
      toast.success(t("home.sessions.sent_to", { device }));
    } catch (error) {
      console.error("Error playing in remote session:", error);
      toast.error(t("common.something_went_wrong"));
    }
  };

  const details = (session: SessionInfoDto) => {
    const { UserId, UserName, Client, NowPlayingItem } = session;
    // Whose it is matters when it isn't yours, or when the name alone won't tell.
    const unclear =
      UserId !== userId ||
      devices.some(
        (other) => other !== session && other.DeviceName === session.DeviceName,
      );
    const owner = unclear ? [UserName, Client].filter(Boolean).join(" · ") : "";
    const playing = [NowPlayingItem?.SeriesName, NowPlayingItem?.Name]
      .filter(Boolean)
      .join(": ");
    return [
      ...(owner ? [owner] : []),
      ...(playing ? [`${t("home.sessions.now_playing")} ${playing}`] : []),
    ];
  };

  return (
    <SheetScrollView>
      <MenuTitle>{t("adafin.detail.menu.remote_session")}</MenuTitle>
      {devices.map((session) => {
        const name = session.DeviceName || session.Client || "";
        return (
          <MenuRow
            key={session.Id}
            label={name}
            details={details(session)}
            onPress={() => void playOn(session.Id ?? "", name)}
          />
        );
      })}
      {devices.length > 0 ? null : isLoading ? (
        <View style={styles.loading}>
          <Loader />
        </View>
      ) : (
        <TideText color='text2' style={styles.note}>
          {isError
            ? t("common.something_went_wrong")
            : t("home.sessions.no_other_devices")}
        </TideText>
      )}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  loading: { paddingVertical: space.l, alignItems: "center" },
  note: { paddingHorizontal: space.xs, paddingBottom: space.m },
});
