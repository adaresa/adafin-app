import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { apiAtom } from "@/utils/atoms/api";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";

interface Hands {
  play: () => void;
  pause: () => void;
  /** In seconds. */
  seek: (to: number) => void;
  skip: (by: number) => void;
  back: number;
  forward: number;
  next?: () => void;
  previous?: () => void;
}

/** The keyboard's media keys, headphones, and the browser's own "now playing". */
export const useMediaSession = (
  item: BaseItemDto | null,
  playing: boolean,
  hands: Hands,
) => {
  const api = useAtomValue(apiAtom);
  const latest = useRef(hands);
  useEffect(() => {
    latest.current = hands;
  });

  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session || !item) return;
    const picture = getItemImageUrl(api, item, "backdrop", { width: 512 });
    session.metadata = new MediaMetadata({
      title: item.Name ?? "",
      artist: item.SeriesName ?? "",
      artwork: picture ? [{ src: picture }] : [],
    });
    return () => {
      session.metadata = null;
    };
  }, [item, api]);

  useEffect(() => {
    if (!navigator.mediaSession) return;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    return () => {
      navigator.mediaSession.playbackState = "none";
    };
  }, [playing]);

  const hasNext = !!hands.next;
  const hasPrevious = !!hands.previous;
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!session) return;
    const now = () => latest.current;
    const actions: [
      MediaSessionAction,
      MediaSessionActionHandler | undefined,
    ][] = [
      ["play", () => now().play()],
      ["pause", () => now().pause()],
      ["seekbackward", () => now().skip(-now().back)],
      ["seekforward", () => now().skip(now().forward)],
      ["seekto", ({ seekTime }) => now().seek(seekTime ?? 0)],
      ["nexttrack", hasNext ? () => now().next?.() : undefined],
      ["previoustrack", hasPrevious ? () => now().previous?.() : undefined],
    ];
    const set = (
      action: MediaSessionAction,
      run: MediaSessionActionHandler | null,
    ) => {
      try {
        session.setActionHandler(action, run);
      } catch {
        // One this browser doesn't know.
      }
    };
    for (const [action, run] of actions) set(action, run ?? null);
    return () => {
      for (const [action] of actions) set(action, null);
    };
  }, [hasNext, hasPrevious]);
};
