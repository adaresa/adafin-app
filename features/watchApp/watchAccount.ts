import type { SegmentSkipMode } from "@/utils/atoms/settings";

/**
 * What the watch app needs to be a remote by itself, read by
 * `targets/AdafinWatch/Account.swift`. Only add fields, and only optional ones:
 * this side is updated over the air and the watch's is not.
 */
export interface WatchAccount {
  server: string;
  token: string;
  userId: string;
  /** This phone's, which the remote leaves out. */
  deviceId: string;
  /** What the server's proxy asks for, by name. */
  headers: Record<string, string>;
  backSeconds: number;
  forwardSeconds: number;
  /** "Next episode" is offered at the end. */
  offersNext: boolean;
  /** Kinds of segment that get no skip button. */
  neverSkip: string[];
}

interface SkipSettings {
  rewindSkipTime: number;
  forwardSkipTime: number;
  autoPlayNextEpisode: boolean;
  skipIntro: SegmentSkipMode;
  skipOutro: SegmentSkipMode;
  skipRecap: SegmentSkipMode;
  skipCommercial: SegmentSkipMode;
  skipPreview: SegmentSkipMode;
}

export const watchAccount = (
  session: Pick<
    WatchAccount,
    "server" | "token" | "userId" | "deviceId" | "headers"
  >,
  settings: SkipSettings,
): WatchAccount => ({
  ...session,
  backSeconds: settings.rewindSkipTime,
  forwardSeconds: settings.forwardSkipTime,
  offersNext: settings.autoPlayNextEpisode !== false,
  neverSkip: Object.entries({
    Intro: settings.skipIntro,
    Outro: settings.skipOutro,
    Recap: settings.skipRecap,
    Commercial: settings.skipCommercial,
    Preview: settings.skipPreview,
  })
    .filter(([, mode]) => mode === "none")
    .map(([type]) => type),
});
