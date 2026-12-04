import type React from "react";
import { createContext, type ReactNode, useContext } from "react";
import { defaultState, type MusicPlayerContextType } from "./types";

export const MusicPlayerContext = createContext<
  MusicPlayerContextType | undefined
>(undefined);

export const useMusicPlayer = () => {
  const context = useContext(MusicPlayerContext);
  if (!context) {
    throw new Error("useMusicPlayer must be used within MusicPlayerProvider");
  }
  return context;
};

const noop = () => {};

const tvValue: MusicPlayerContextType = {
  ...defaultState,
  isPlayerReady: false,
  playTrack: noop,
  playQueue: noop,
  playAlbum: noop,
  playPlaylist: noop,
  pause: noop,
  resume: noop,
  togglePlayPause: noop,
  next: noop,
  previous: noop,
  seek: noop,
  stop: noop,
  addToQueue: noop,
  playNext: noop,
  removeFromQueue: noop,
  moveInQueue: noop,
  reorderQueue: noop,
  clearQueue: noop,
  jumpToIndex: noop,
  canEditQueue: false,
  setRepeatMode: noop,
  toggleShuffle: noop,
  setProgress: noop,
  setDuration: noop,
  setIsPlaying: noop,
  reportProgress: noop,
  onTrackEnd: noop,
  syncFromTrackPlayer: noop,
  trackLeftAt: noop,
  triggerLookahead: noop,
};

/** TV plays no music: every action is a no-op. */
export const TVMusicPlayerProvider: React.FC<{ children: ReactNode }> = ({
  children,
}) => (
  <MusicPlayerContext.Provider value={tvValue}>
    {children}
  </MusicPlayerContext.Provider>
);
