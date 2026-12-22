import type { Href } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import useRouter from "@/hooks/useAppRouter";
import { useSettings } from "@/utils/atoms/settings";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";

export const PluginSettings = () => {
  const { settings, updateSettings } = useSettings();

  const router = useRouter();

  const { t } = useTranslation();

  const [showAll, setShowAll] = useState(false);

  if (!settings) return null;

  // Whether set here or handed out by the server.
  const services: { title: string; href: Href; used: boolean }[] = [
    {
      title: "Seerr",
      href: "/settings/plugins/seerr/page",
      used: Boolean(settings.seerrServerUrl),
    },
    {
      title: "Streamystats",
      href: "/settings/plugins/streamystats/page",
      used: Boolean(settings.streamyStatsServerUrl),
    },
    {
      title: "Marlin Search",
      href: "/settings/plugins/marlin-search/page",
      used: Boolean(settings.marlinServerUrl),
    },
    {
      title: "KefinTweaks",
      href: "/settings/plugins/kefinTweaks/page",
      used: settings.useKefinTweaks,
    },
  ];
  const inUse = services.filter(({ used }) => used);

  return (
    <ListGroup
      title={t("home.settings.plugins.plugins_title")}
      className='mb-4'
    >
      {(showAll ? services : inUse).map(({ title, href }) => (
        <ListItem
          key={title}
          onPress={() => router.push(href)}
          title={title}
          showArrow
        />
      ))}
      {!showAll && inUse.length < services.length ? (
        <ListItem
          onPress={() => setShowAll(true)}
          title={t("home.settings.plugins.more_services")}
          subtitle={t("home.settings.plugins.more_services_hint")}
        />
      ) : null}
      {/* Lookups the client makes directly, without going through Jellyfin. */}
      <ListItem
        title={t("home.settings.plugins.wikidata_awards")}
        subtitle={t("home.settings.plugins.wikidata_awards_hint")}
      >
        <SettingSwitch
          value={settings.wikidataAwardsEnabled}
          onValueChange={(value) =>
            updateSettings({ wikidataAwardsEnabled: value })
          }
        />
      </ListItem>
      <ListItem
        title={t("home.settings.plugins.opensubtitles_enabled")}
        subtitle={t("home.settings.plugins.opensubtitles_enabled_hint")}
      >
        <SettingSwitch
          value={settings.openSubtitlesEnabled}
          onValueChange={(value) =>
            updateSettings({ openSubtitlesEnabled: value })
          }
        />
      </ListItem>
    </ListGroup>
  );
};
