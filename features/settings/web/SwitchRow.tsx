import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListItem } from "@/components/list/ListItem";
import { useSettings } from "@/utils/atoms/settings";

/** A setting that is on or off, greyed out while the server's administrator holds it. */
export function SwitchRow({
  setting,
  title,
  subtitle,
}: {
  setting:
    | "rememberAudioSelections"
    | "rememberSubtitleSelections"
    | "showTechnicalDetails"
    | "useEpisodeImagesForNextUp"
    | "showCustomMenuLinks";
  title: string;
  subtitle?: string;
}) {
  const { settings, updateSettings, pluginSettings } = useSettings();
  const locked = pluginSettings?.[setting]?.locked;
  return (
    <ListItem title={title} subtitle={subtitle} disabledByAdmin={locked}>
      <SettingSwitch
        value={settings[setting]}
        disabled={locked}
        onValueChange={(value) => updateSettings({ [setting]: value })}
      />
    </ListItem>
  );
}
