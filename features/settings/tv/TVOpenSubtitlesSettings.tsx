import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Text } from "@/components/common/Text";
import { TVSectionHeader, TVSettingsTextInput } from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { useSettings } from "@/utils/atoms/settings";

/** The OpenSubtitles API key, used for client-side subtitle search. */
export function TVOpenSubtitlesSettings() {
  const { t } = useTranslation();
  const { settings, updateSettings } = useSettings();
  const typography = useScaledTVTypography();

  // Committed on blur only.
  const [openSubtitlesApiKey, setOpenSubtitlesApiKey] = useState(
    settings.openSubtitlesApiKey || "",
  );

  return (
    <>
      <TVSectionHeader
        title={
          t("home.settings.subtitles.opensubtitles_title") || "OpenSubtitles"
        }
      />
      <Text
        style={{
          color: "#9CA3AF",
          fontSize: typography.callout - 2,
          marginBottom: 16,
          marginLeft: 8,
        }}
      >
        {t("home.settings.subtitles.opensubtitles_hint") ||
          "Enter your OpenSubtitles API key to enable client-side subtitle search as a fallback when your Jellyfin server doesn't have a subtitle provider configured."}
      </Text>
      <TVSettingsTextInput
        label={t("home.settings.subtitles.opensubtitles_api_key") || "API Key"}
        value={openSubtitlesApiKey}
        placeholder={
          t("home.settings.subtitles.opensubtitles_api_key_placeholder") ||
          "Enter API key..."
        }
        onChangeText={setOpenSubtitlesApiKey}
        onBlur={() => updateSettings({ openSubtitlesApiKey })}
        secureTextEntry
      />
      <Text
        style={{
          color: "#6B7280",
          fontSize: typography.callout - 4,
          marginTop: 8,
          marginLeft: 8,
        }}
      >
        {t("home.settings.subtitles.opensubtitles_get_key") ||
          "Get your free API key at opensubtitles.com/en/consumers"}
      </Text>
    </>
  );
}
