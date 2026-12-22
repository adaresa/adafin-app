import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { layout, radii, sizes } from "@/design/space";
import { musicTitleId } from "@/features/downloads/model";
import { audioStorageEvents, downloadTrack } from "@/providers/AudioStorage";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { getJellyfinHeadersForUrl } from "@/utils/customHeaders";
import { getAudioStreamUrl } from "@/utils/jellyfin/audio/getAudioStreamUrl";
import { useTracksStorage } from "./useTrackStorage";

/** Play and Shuffle for a list of songs, and Download when `isDownloaded` (stable) is given. */
export function MusicPlayActions({
  tracks,
  isDownloaded,
}: {
  tracks: BaseItemDto[] | undefined;
  isDownloaded?: (itemId: string | undefined) => boolean;
}) {
  const { t } = useTranslation();
  const { playQueue } = useMusicPlayer();
  const none = !tracks?.length;

  const play = () => {
    if (tracks?.length) playQueue(tracks, 0);
  };
  const shuffle = () => {
    if (!tracks?.length) return;
    playQueue(
      [...tracks].sort(() => Math.random() - 0.5),
      0,
    );
  };

  return (
    <View style={styles.row}>
      <Button
        icon='play'
        label={t("music.play")}
        onPress={play}
        disabled={none}
        style={styles.button}
      />
      <Button
        variant='quiet'
        icon='shuffle'
        label={t("music.shuffle")}
        onPress={shuffle}
        disabled={none}
        style={styles.button}
      />
      {isDownloaded && !none ? (
        <DownloadAll tracks={tracks} isDownloaded={isDownloaded} />
      ) : null}
    </View>
  );
}

function DownloadAll({
  tracks,
  isDownloaded,
}: {
  tracks: BaseItemDto[];
  isDownloaded: (itemId: string | undefined) => boolean;
}) {
  const { t } = useTranslation();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const [starting, setStarting] = useState(false);
  const storage = useTracksStorage(tracks, isDownloaded);
  const complete = storage === "downloaded";
  const busy = starting || storage === "downloading";

  const download = useCallback(async () => {
    if (!api || !user?.Id) return;
    setStarting(true);
    const removed = new Set<string>();
    const onRemoved = ({ titleId }: { titleId: string }) => {
      removed.add(titleId);
    };
    audioStorageEvents.on("removed", onRemoved);
    try {
      for (const track of tracks) {
        if (!track.Id || isDownloaded(track.Id)) continue;
        const result = await getAudioStreamUrl(api, user.Id, track.Id);
        // Removed in Downloads while the rest was still starting.
        if (removed.has(musicTitleId(track) ?? "")) continue;
        if (result?.url && !result.isTranscoding) {
          await downloadTrack(track.Id, result.url, {
            permanent: true,
            container: result.mediaSource?.Container || undefined,
            item: track,
            headers: getJellyfinHeadersForUrl(result.url, api?.basePath),
          });
        }
      }
    } catch {
      // The songs that did start show it in their rows.
    }
    audioStorageEvents.off("removed", onRemoved);
    setStarting(false);
  }, [tracks, api, user?.Id, isDownloaded]);

  return (
    <PressableScale
      onPress={download}
      disabled={complete || busy}
      scale={PRESS_SCALE_SMALL}
      haptic='start'
      accessibilityRole='button'
      accessibilityLabel={
        complete ? t("music.track_options.downloaded") : t("music.download_all")
      }
      accessibilityState={{ disabled: complete || busy, busy }}
      style={styles.round}
    >
      {busy ? (
        <ActivityIndicator size='small' color={tide.text} />
      ) : (
        <TideIcon
          name={complete ? "downloaded" : "download"}
          size={22}
          color={complete ? tide.text2 : tide.text}
        />
      )}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    alignSelf: "stretch",
    paddingHorizontal: layout.screenMargin,
  },
  button: { flex: 1, paddingHorizontal: 12 },
  round: {
    width: sizes.buttonHeight,
    height: sizes.buttonHeight,
    borderRadius: radii.capsule,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
});
