import { useTranslation } from "react-i18next";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { UPSTREAM_PROJECT } from "@/constants/Identity";
import { SettingsPage } from "@/features/settings/SettingsPage";
import useRouter from "@/hooks/useAppRouter";
import { licenseDocument, licenseHref } from "./licenseData";

/** The licences of what a browser runs: not the phones' video players and iOS libraries. */
export function LicensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const components = licenseDocument().components.map((component, index) => ({
    ...component,
    index,
  }));
  return (
    <SettingsPage title={t("adafin.about.open_source_licenses")}>
      <ListGroup title={t("adafin.about.section_upstream")}>
        <ListItem
          title={UPSTREAM_PROJECT.name}
          subtitle={UPSTREAM_PROJECT.license}
          onPress={() => router.push(licenseHref("upstream"))}
          showArrow
        />
      </ListGroup>
      {(["font", "npm"] as const).map((source) => (
        <ListGroup
          key={source}
          title={t(
            source === "font"
              ? "adafin.about.section_fonts"
              : "adafin.about.section_npm",
          )}
        >
          {components
            .filter((component) => component.source === source)
            .map(({ index, name, version, license }) => (
              <ListItem
                key={index}
                title={name}
                subtitle={[version, license].filter(Boolean).join(" · ")}
                onPress={() => router.push(licenseHref(index))}
                showArrow
              />
            ))}
        </ListGroup>
      ))}
    </SettingsPage>
  );
}
