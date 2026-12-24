declare module "@jellyfin/libass-wasm" {
  export default class SubtitlesOctopus {
    constructor(options: {
      video: HTMLVideoElement;
      subUrl: string;
      fonts?: string[];
      workerUrl: string;
      fallbackFont?: string;
      targetFps?: number;
      dropAllAnimations?: boolean;
    });
    dispose(): void;
  }
}
