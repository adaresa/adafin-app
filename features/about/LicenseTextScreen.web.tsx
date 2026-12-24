import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { SettingsPage } from "@/features/settings/SettingsPage";
import css from "./about.module.css";
import { reflowLicenseText, resolveLicense } from "./licenseData";

/** One licence text: Adafin's own ("app") or a component's, by index. */
export function LicenseTextScreen() {
  const { t } = useTranslation();
  const { key } = useLocalSearchParams<{ key?: string }>();
  const license = resolveLicense(key, t("adafin.about.app_license"));
  if (!license) {
    return (
      <SettingsPage title={t("adafin.about.licenses")}>
        <p className={css.source}>{t("adafin.about.license_not_found")}</p>
      </SettingsPage>
    );
  }
  const { title, component, text } = license;
  return (
    <SettingsPage title={title}>
      {component ? (
        <p className={css.source}>
          {[component.version, component.license].filter(Boolean).join(" · ")}
          {component.url ? (
            <>
              <br />
              <a href={component.url} target='_blank' rel='noreferrer'>
                {component.url}
              </a>
            </>
          ) : null}
          {key === "upstream" ? (
            <>
              <br />
              {t("adafin.about.upstream_note", { upstream: title })}
            </>
          ) : null}
        </p>
      ) : null}
      <p className={css.text}>
        {text
          ? reflowLicenseText(text)
          : t("adafin.about.no_license_file", {
              license: component?.license ?? "",
            })}
      </p>
    </SettingsPage>
  );
}
