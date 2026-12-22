import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { Linking, StyleSheet, View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import {
  ADAFIN_PRIVACY_POLICY_URL,
  ADAFIN_SOURCE_URL,
  ADAFIN_SUPPORT_URL,
  UPSTREAM_PROJECT,
} from "@/constants/Identity";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";
import { TideText } from "@/design/components/TideText";
import { SettingsPage } from "@/features/settings/SettingsPage";
import { runningUpdate } from "@/features/updates/otaUpdates";
import useRouter from "@/hooks/useAppRouter";
import { getVersionInfo } from "@/utils/version";
import { aboutHrefs, licenseHref } from "./licenseData";

const openUrl = (url: string) => {
  Linking.openURL(url).catch(() => {});
};

// The licences are here for App Store review, MPL-2.0 §3.2 and the iOS player's GPL notice.
export function AboutScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { display: version } = getVersionInfo();
  const update = runningUpdate();
  const updateValue =
    update.kind === "update"
      ? [update.id, update.createdAt?.toLocaleDateString()]
          .filter(Boolean)
          .join(" · ")
      : t(
          update.kind === "embedded"
            ? "adafin.about.update_embedded"
            : "adafin.about.update_off",
        );

  return (
    <SettingsPage title={t("adafin.about.title")}>
      <ListGroup
        description={t("adafin.about.based_on", {
          upstream: UPSTREAM_PROJECT.name,
        })}
      >
        <ListItem title={t("adafin.about.version")} value={version} />
        <ListItem
          title={t("adafin.about.update")}
          subtitle={
            update.channel && update.runtime
              ? t("adafin.about.update_details", {
                  channel: update.channel,
                  runtime: update.runtime,
                })
              : undefined
          }
          value={updateValue}
        />
        <ListItem
          title={t("adafin.about.source_code")}
          subtitle={ADAFIN_SOURCE_URL.replace(/^https:\/\//, "")}
          onPress={() => openUrl(ADAFIN_SOURCE_URL)}
          showArrow
        />
        {ADAFIN_PRIVACY_POLICY_URL ? (
          <ListItem
            title={t("adafin.about.privacy_policy")}
            onPress={() => openUrl(ADAFIN_PRIVACY_POLICY_URL!)}
            showArrow
          />
        ) : null}
        {ADAFIN_SUPPORT_URL ? (
          <ListItem
            title={t("adafin.about.support")}
            onPress={() => openUrl(ADAFIN_SUPPORT_URL!)}
            showArrow
          />
        ) : null}
      </ListGroup>

      <ListGroup title={t("adafin.about.licenses")}>
        <ListItem
          title={t("adafin.about.app_license")}
          onPress={() => router.push(licenseHref("app"))}
          showArrow
        />
        <ListItem
          title={t("adafin.about.upstream_project", {
            upstream: UPSTREAM_PROJECT.name,
          })}
          onPress={() => openUrl(UPSTREAM_PROJECT.url)}
          showArrow
        />
        <ListItem
          title={t("adafin.about.player_notice")}
          onPress={() => router.push(aboutHrefs.player)}
          showArrow
        />
        <ListItem
          title={t("adafin.about.open_source_licenses")}
          onPress={() => router.push(aboutHrefs.licenses)}
          showArrow
        />
      </ListGroup>

      {/* Not translated: nobody else sees it. */}
      {__DEV__ || PERF_TRACE_ENABLED ? (
        <ListGroup title='Development'>
          {__DEV__ ? (
            <ListItem
              title='Design gallery'
              onPress={() => router.push(aboutHrefs.designGallery)}
              showArrow
            />
          ) : null}
          {PERF_TRACE_ENABLED ? (
            <ListItem
              title='Performance trace'
              onPress={() => router.push(aboutHrefs.perfTrace)}
              showArrow
            />
          ) : null}
        </ListGroup>
      ) : null}

      {/* TMDB's API terms: their notice, and their logo unmodified and
            less prominent than the app's own marks. */}
      <View style={styles.tmdb}>
        <Image
          source={require("@/assets/images/tmdb_logo.svg")}
          contentFit='contain'
          style={styles.tmdbLogo}
          accessibilityLabel='TMDB'
        />
        <TideText variant='caption' color='text3' style={styles.tmdbText}>
          {t("adafin.about.tmdb_notice")}
        </TideText>
      </View>
    </SettingsPage>
  );
}

const styles = StyleSheet.create({
  tmdb: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 4,
  },
  tmdbLogo: { width: 44, height: 19 },
  tmdbText: { flex: 1 },
});
