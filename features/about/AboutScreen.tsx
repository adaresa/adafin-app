import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { Linking, Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import {
  ADAFIN_PRIVACY_POLICY_URL,
  ADAFIN_SOURCE_URL,
  ADAFIN_SUPPORT_URL,
  UPSTREAM_PROJECT,
} from "@/constants/Identity";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";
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
  const insets = useSafeAreaInsets();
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
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left,
        paddingRight: insets.right,
      }}
    >
      <View
        style={[
          styles.content,
          { paddingTop: Platform.OS === "android" ? 10 : 0 },
        ]}
      >
        <ListGroup title='Adafin' style={styles.group}>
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

        <Text style={styles.paragraph}>
          {t("adafin.about.based_on", { upstream: UPSTREAM_PROJECT.name })}
        </Text>

        <ListGroup title={t("adafin.about.licenses")} style={styles.group}>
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
          <ListGroup title='Development' style={styles.group}>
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
          <Text style={[styles.paragraph, styles.tmdbText]}>
            {t("adafin.about.tmdb_notice")}
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 96 },
  group: { marginBottom: 16 },
  paragraph: {
    fontSize: 13,
    lineHeight: 18,
    color: "#a3a3a3",
    marginHorizontal: 16,
    marginBottom: 24,
  },
  tmdb: { flexDirection: "row", alignItems: "center", marginLeft: 16 },
  tmdbLogo: { width: 44, height: 19 },
  tmdbText: { flex: 1, marginLeft: 12, marginRight: 16, marginBottom: 0 },
});
