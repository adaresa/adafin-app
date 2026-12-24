import { useEffect, useRef } from "react";
import TrackPlayer, {
  Event,
  type PlaybackActiveTrackChangedEvent,
  State,
  useActiveTrack,
  usePlaybackState,
  useProgress,
} from "react-native-track-player";
import { remoteTarget } from "@/modules/mpv-player/src/cast";
import {
  audioStorageEvents,
  deleteTrack,
  getLocalPath,
  isPermanentlyDownloaded,
} from "@/providers/AudioStorage";
import { useMusicPlayer } from "@/providers/MusicPlayerProvider";
import { writeErrorLog } from "@/utils/log";

/** A Cast session, also one still connecting, takes the queue from the phone. Read live, not from a render. */
const castTakesQueue = () => {
  const { state, target } = remoteTarget();
  return (
    target?.kind === "cast" && (state === "connecting" || state === "connected")
  );
};

// Mounted once the player is ready: these hooks read native state once, on mount.
const MusicPlaybackPolling: React.FC = () => {
  const { position, duration } = useProgress(1000);
  const playbackState = usePlaybackState();
  const activeTrack = useActiveTrack();
  const {
    setProgress,
    setDuration,
    setIsPlaying,
    reportProgress,
    syncFromTrackPlayer,
  } = useMusicPlayer();

  const lastReportedProgressRef = useRef(0);

  useEffect(() => {
    if (position > 0) {
      setProgress(position);
    }
  }, [position, setProgress]);

  useEffect(() => {
    if (duration > 0) {
      setDuration(duration);
    }
  }, [duration, setDuration]);

  useEffect(() => {
    const isPlaying = playbackState.state === State.Playing;
    setIsPlaying(isPlaying);
  }, [playbackState.state, setIsPlaying]);

  useEffect(() => {
    if (activeTrack) {
      syncFromTrackPlayer();
    }
  }, [activeTrack?.id, syncFromTrackPlayer]);

  // Every ~10 s. A new track or a seek back restarts the count, or heartbeats wait for the old position.
  useEffect(() => {
    if (position < lastReportedProgressRef.current) {
      lastReportedProgressRef.current = position;
    }
    if (
      Math.floor(position) - Math.floor(lastReportedProgressRef.current) >=
      10
    ) {
      lastReportedProgressRef.current = position;
      reportProgress();
    }
  }, [position, reportProgress]);

  return null;
};

// The listeners need no player and must exist before the first track, or its change is missed.
export const MusicPlaybackEngine: React.FC = () => {
  const { isPlayerReady, onTrackEnd, triggerLookahead, trackLeftAt } =
    useMusicPlayer();
  // Counts track loads: a stream that fails is played again once per load.
  const trackLoadRef = useRef(0);
  const replayedLoadRef = useRef(-1);

  useEffect(() => {
    const subscription =
      TrackPlayer.addEventListener<PlaybackActiveTrackChangedEvent>(
        Event.PlaybackActiveTrackChanged,
        async (event) => {
          trackLoadRef.current += 1;
          // Before the active track hook's sync, which reports the track's stop.
          if (event.lastTrack?.id) {
            trackLeftAt(event.lastTrack.id, event.lastPosition);
          }

          if (event.track) {
            triggerLookahead();

            const trackId = event.track.id;
            const currentUrl = event.track.url as string;

            if (trackId && currentUrl && !currentUrl.startsWith("file://")) {
              const cachedPath = getLocalPath(trackId);
              if (cachedPath) {
                console.log(
                  `[AudioCache] Switching to cached version for ${trackId}`,
                );
                try {
                  const currentIndex = await TrackPlayer.getActiveTrackIndex();
                  if (currentIndex !== undefined && currentIndex >= 0) {
                    const queue = await TrackPlayer.getQueue();
                    const track = queue[currentIndex];
                    await TrackPlayer.remove(currentIndex);
                    await TrackPlayer.add(
                      { ...track, url: cachedPath },
                      currentIndex,
                    );
                    await TrackPlayer.skip(currentIndex);
                    await TrackPlayer.play();
                  }
                } catch (error) {
                  console.warn(
                    "[AudioCache] Failed to switch to cached version:",
                    error,
                  );
                }
              }
            }
          }

          if (event.lastTrack && !event.track) {
            onTrackEnd();
          }
        },
      );

    return () => subscription.remove();
  }, [onTrackEnd, triggerLookahead, trackLeftAt]);

  useEffect(() => {
    const onComplete = async ({
      itemId,
      localPath,
    }: {
      itemId: string;
      localPath: string;
    }) => {
      console.log(`[AudioCache] Track ${itemId} cached successfully`);

      try {
        const queue = await TrackPlayer.getQueue();
        const currentIndex = await TrackPlayer.getActiveTrackIndex();

        const trackIndex = queue.findIndex((t) => t.id === itemId);

        if (trackIndex >= 0 && trackIndex !== currentIndex) {
          const track = queue[trackIndex];
          const localUrl = localPath.startsWith("file://")
            ? localPath
            : `file://${localPath}`;

          if (track.url === localUrl) return;

          console.log(
            `[AudioCache] Updating queue track ${trackIndex} to use cached file`,
          );

          await TrackPlayer.remove(trackIndex);
          await TrackPlayer.add({ ...track, url: localUrl }, trackIndex);
        }
      } catch (error) {
        console.warn("[AudioCache] Failed to update queue:", error);
      }
    };

    audioStorageEvents.on("complete", onComplete);
    return () => {
      audioStorageEvents.off("complete", onComplete);
    };
  }, []);

  // Playback errors: a stream is played again once, a corrupted cache file is dropped.
  useEffect(() => {
    const subscription = TrackPlayer.addEventListener(
      Event.PlaybackError,
      async (event) => {
        const load = trackLoadRef.current;
        const activeTrack = await TrackPlayer.getActiveTrack();
        if (!activeTrack?.url) return;

        const url = activeTrack.url as string;
        if (!url.startsWith("file://")) {
          const playWhenReady = await TrackPlayer.getPlayWhenReady();
          writeErrorLog("[MusicPlayer] Playback error for stream", {
            trackId: activeTrack.id,
            playWhenReady,
            event,
          });
          // A seek right after a load can fail the decoding. Not play(): retry() reloads at the
          // position and keeps a pause that lands meanwhile.
          if (
            castTakesQueue() ||
            !playWhenReady ||
            load !== trackLoadRef.current ||
            replayedLoadRef.current === load
          )
            return;
          replayedLoadRef.current = load;
          await TrackPlayer.retry().catch((error) =>
            writeErrorLog(
              "[MusicPlayer] Replay after a playback error failed",
              error,
            ),
          );
          return;
        }

        console.warn(
          `[MusicPlayer] Playback error for cached file: ${activeTrack.id}`,
          event,
        );

        // A song someone downloaded stays theirs: one failed play may not be the file.
        if (activeTrack.id && !isPermanentlyDownloaded(activeTrack.id)) {
          try {
            await deleteTrack(activeTrack.id);
            console.log(
              `[MusicPlayer] Deleted corrupted cache file: ${activeTrack.id}`,
            );
          } catch (error) {
            console.warn(
              "[MusicPlayer] Failed to delete corrupted file:",
              error,
            );
          }
        }

        try {
          await TrackPlayer.skipToNext();
        } catch {
          await TrackPlayer.stop();
        }
      },
    );

    return () => subscription.remove();
  }, []);

  return isPlayerReady ? <MusicPlaybackPolling /> : null;
};
