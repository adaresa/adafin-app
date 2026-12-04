import type { Settings } from "@/utils/atoms/settings";

/** From the engine, not the address: Streamystats can be set up with Jellyfin search kept. */
export const streamystatsAnswersSearch = (
  settings: Pick<Settings, "searchEngine"> | null | undefined,
): boolean => settings?.searchEngine === "Streamystats";
