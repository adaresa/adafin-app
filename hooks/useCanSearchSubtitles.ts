import { useAtomValue } from "jotai";
import { userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { canSearchServerSubtitles } from "@/utils/jellyfin/subtitleSearchAccess";

/** Whether a subtitle search can find anything: on the server, or with the user's own OpenSubtitles key. */
export function useCanSearchSubtitles(): boolean {
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const ownKey =
    settings.openSubtitlesEnabled !== false &&
    !!settings.openSubtitlesApiKey?.trim();
  return ownKey || canSearchServerSubtitles(user);
}
