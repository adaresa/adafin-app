import { NativeModule, requireNativeModule } from "expo";

import { MpvPlayerModuleEvents } from "./MpvPlayer.types";

declare class MpvPlayerModule extends NativeModule<MpvPlayerModuleEvents> {
  hello(): string;
  setValueAsync(value: string): Promise<void>;
  /** Prefer the wrappers in `@/utils/profiles/codecSupport`: they handle older binaries. */
  supportsAv1HardwareDecode(): boolean;
}

export default requireNativeModule<MpvPlayerModule>("MpvPlayer");
