import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { PlatformDropdown } from "@/components/PlatformDropdown";
import { SettingValue } from "@/features/settings/SettingValue";
import { APP_LANGUAGES } from "@/i18n";
import { useSettings } from "@/utils/atoms/settings";
import { ListItem } from "../../components/list/ListItem";

/** The language row of Settings' list. */
export const AppLanguageSelector: React.FC = () => {
  const isTv = Platform.isTV;
  const { settings, updateSettings } = useSettings();
  const { t } = useTranslation();

  const optionGroups = useMemo(() => {
    const options = [
      {
        type: "radio" as const,
        label: t("home.settings.languages.system"),
        value: "system",
        selected: !settings?.preferedLanguage,
        onPress: () => updateSettings({ preferedLanguage: undefined }),
      },
      ...APP_LANGUAGES.map((lang) => ({
        type: "radio" as const,
        label: lang.label,
        value: lang.value,
        selected: lang.value === settings?.preferedLanguage,
        onPress: () => updateSettings({ preferedLanguage: lang.value }),
      })),
    ];

    return [
      {
        options,
      },
    ];
  }, [settings?.preferedLanguage, t, updateSettings]);

  if (isTv) return null;
  if (!settings) return null;

  return (
    <ListItem icon='language' title={t("home.settings.languages.app_language")}>
      <PlatformDropdown
        groups={optionGroups}
        trigger={
          <SettingValue
            label={
              APP_LANGUAGES.find((l) => l.value === settings?.preferedLanguage)
                ?.label || t("home.settings.languages.system")
            }
          />
        }
        title={t("home.settings.languages.title")}
      />
    </ListItem>
  );
};
