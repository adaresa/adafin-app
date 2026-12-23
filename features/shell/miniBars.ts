import { atom, useAtomValue } from "jotai";
import { MINI_PLAYER_GAP, MINI_PLAYER_HEIGHT } from "@/constants/Music";
import { leftVideoShownAtom } from "@/features/remote/playDevices";
import { remoteSnapshotAtom } from "@/features/remote/remoteAtoms";

/** The song's bar is up. Set by the bar, so that a page can ask without rendering every second. */
export const musicBarShownAtom = atom(false);

/** The bar about another device: what it plays, or could go on with. */
export const remoteBarShownAtom = atom(
  (get) => get(remoteSnapshotAtom) !== null || get(leftVideoShownAtom),
);

const spaceAtom = atom(
  (get) =>
    (Number(get(musicBarShownAtom)) + Number(get(remoteBarShownAtom))) *
    (MINI_PLAYER_HEIGHT + MINI_PLAYER_GAP),
);

/** The height the bars over the tab bar take: the song that plays here, and what plays on the TV. */
export const useMiniBarsSpace = (): number => useAtomValue(spaceAtom);
