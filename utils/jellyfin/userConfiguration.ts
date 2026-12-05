// Types-only imports, so the mapping stays unit-testable apart from its hook.
import type { UserConfiguration } from "@jellyfin/sdk/lib/generated-client/models";
import type { Settings } from "@/utils/atoms/settings";

/**
 * Only the keys in `update`, so spreading onto `user.Configuration` keeps the
 * server's other values. A `null` language ("None") becomes `""` to clear it.
 */
export function buildUserConfigurationPayload(
  update: Partial<Settings>,
): Partial<UserConfiguration> {
  const payload: Partial<UserConfiguration> = {};

  if (update?.subtitleMode !== undefined) {
    payload.SubtitleMode = update.subtitleMode;
  }
  if (update?.playDefaultAudioTrack !== undefined) {
    payload.PlayDefaultAudioTrack = update.playDefaultAudioTrack;
  }
  if (update?.rememberAudioSelections !== undefined) {
    payload.RememberAudioSelections = update.rememberAudioSelections;
  }
  if (update?.rememberSubtitleSelections !== undefined) {
    payload.RememberSubtitleSelections = update.rememberSubtitleSelections;
  }

  if (update?.defaultAudioLanguage !== undefined) {
    payload.AudioLanguagePreference =
      update.defaultAudioLanguage === null
        ? ""
        : (update.defaultAudioLanguage?.ThreeLetterISOLanguageName ?? "");
  }

  if (update?.defaultSubtitleLanguage !== undefined) {
    payload.SubtitleLanguagePreference =
      update.defaultSubtitleLanguage === null
        ? ""
        : (update.defaultSubtitleLanguage?.ThreeLetterISOLanguageName ?? "");
  }

  return payload;
}
