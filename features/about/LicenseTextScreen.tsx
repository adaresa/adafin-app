import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { Colors } from "@/constants/Colors";
import { layout } from "@/design/space";
import { reflowLicenseText, resolveLicense } from "./licenseData";

/** One licence text: Adafin's own ("app") or a component's, by index. */
export function LicenseTextScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key?: string }>();
  const license = useMemo(
    () => resolveLicense(key, t("adafin.about.app_license")),
    [key, t],
  );

  useEffect(() => {
    if (license) navigation.setOptions({ title: license.title });
  }, [navigation, license]);

  if (!license) {
    return (
      <View style={styles.centered}>
        <Text style={styles.detail}>{t("adafin.about.license_not_found")}</Text>
      </View>
    );
  }

  const { component, text } = license;
  const url = component?.url;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{
        paddingLeft: insets.left + layout.screenMargin,
        paddingRight: insets.right + layout.screenMargin,
        paddingTop: Platform.OS === "android" ? 10 : 0,
        paddingBottom: insets.bottom + 32,
      }}
    >
      {component ? (
        <Text style={styles.detail}>
          {[component.version, component.license].filter(Boolean).join(" · ")}
        </Text>
      ) : null}
      {url ? (
        <Pressable
          accessibilityRole='link'
          onPress={() => Linking.openURL(url).catch(() => {})}
        >
          <Text style={styles.link}>{url}</Text>
        </Pressable>
      ) : null}
      {key === "upstream" ? (
        <Text style={styles.detail}>
          {t("adafin.about.upstream_note", { upstream: license.title })}
        </Text>
      ) : null}
      <Text selectable style={styles.text}>
        {(text && reflowLicenseText(text)) ??
          t("adafin.about.no_license_file", {
            license: component?.license ?? "",
          })}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
  detail: { fontSize: 13, color: "#a3a3a3", marginTop: 8 },
  link: { fontSize: 13, color: Colors.primary, marginTop: 8 },
  text: { marginTop: 16, fontSize: 13, lineHeight: 19 },
});
