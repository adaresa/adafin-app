import type { UserDto } from "@jellyfin/sdk/lib/generated-client";

/**
 * The server's subtitle routes need admin or the subtitle management
 * permission. An unloaded policy is let through; the server decides anyway.
 */
export const canSearchServerSubtitles = (
  user: UserDto | null | undefined,
): boolean => {
  const policy = user?.Policy;
  if (!policy) return true;
  return (
    policy.IsAdministrator === true || policy.EnableSubtitleManagement === true
  );
};

/** Its own class so the screens can say so instead of blaming the provider. */
export class SubtitleSearchNotAllowedError extends Error {
  constructor() {
    super("Subtitle search is not allowed for this user");
    this.name = "SubtitleSearchNotAllowedError";
  }
}

/** Without an OpenSubtitles key, a failure most likely means no server provider. */
export const subtitleSearchErrorMessage = (
  error: unknown,
  hasOpenSubtitlesApiKey: boolean,
  t: (key: string) => string,
): string => {
  if (error instanceof SubtitleSearchNotAllowedError) {
    return t("player.subtitle_search_not_allowed");
  }
  if (!hasOpenSubtitlesApiKey) return t("player.no_subtitle_provider");
  return error instanceof Error ? error.message : String(error);
};
