import { Asset } from "expo-asset";
import { useTranslation } from "react-i18next";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import {
  ADAFIN_PRIVACY_POLICY_URL,
  ADAFIN_SOURCE_URL,
  ADAFIN_SUPPORT_URL,
} from "@/constants/Identity";
import { SettingsPage } from "@/features/settings/SettingsPage";
import useRouter from "@/hooks/useAppRouter";
import { readFromLog } from "@/utils/log";
import { getVersionInfo } from "@/utils/version";
import css from "./about.module.css";
import { aboutHrefs, licenseHref } from "./licenseData";

const TMDB_LOGO = Asset.fromModule(
  require("@/assets/images/tmdb_logo.svg"),
).uri;

const openUrl = (url: string) => void window.open(url, "_blank", "noopener");

/** The phone's log page, as the file it exports. */
const saveLogs = () => {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(readFromLog(), null, 2)], { type: "text/plain" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "adafin-logs.txt";
  link.click();
  // Not at once: some browsers begin the download after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};

/** About, in a browser: the server updates the page, and the phone's video player is not in it. */
export function AboutScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const links = [
    { title: t("adafin.about.source_code"), url: ADAFIN_SOURCE_URL },
    { title: t("adafin.about.privacy_policy"), url: ADAFIN_PRIVACY_POLICY_URL },
    { title: t("adafin.about.support"), url: ADAFIN_SUPPORT_URL },
  ];
  return (
    <SettingsPage title={t("adafin.about.title")}>
      <ListGroup>
        <ListItem
          title={t("adafin.about.version")}
          value={getVersionInfo().display}
        />
        {links.map(({ title, url }) =>
          url ? (
            <ListItem
              key={title}
              title={title}
              onPress={() => openUrl(url)}
              showArrow
            />
          ) : null,
        )}
        <ListItem
          title={t("home.settings.logs.export_logs")}
          onPress={saveLogs}
        />
      </ListGroup>
      <ListGroup title={t("adafin.about.licenses")}>
        <ListItem
          title={t("adafin.about.app_license")}
          onPress={() => router.push(licenseHref("app"))}
          showArrow
        />
        <ListItem
          title={t("adafin.about.open_source_licenses")}
          onPress={() => router.push(aboutHrefs.licenses)}
          showArrow
        />
      </ListGroup>
      {/* TMDB's API terms: their notice, and their logo unmodified and small. */}
      <div className={css.tmdb}>
        <img src={TMDB_LOGO} width={44} height={19} alt='TMDB' />
        <p>{t("adafin.about.tmdb_notice")}</p>
      </div>
    </SettingsPage>
  );
}
