import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { UPSTREAM_PROJECT } from "@/constants/Identity";
import useRouter from "@/hooks/useAppRouter";
import {
  type LicensedComponent,
  type LicenseTextKey,
  licenseDocument,
  licenseHref,
} from "./licenseData";

type Row = {
  key: LicenseTextKey;
  name: string;
  version: string | null;
  license: string;
};

const SECTION_ORDER: LicensedComponent["source"][] = [
  "native",
  "font",
  "cocoapods",
  "npm",
];

export function LicensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const sections = useMemo(() => {
    const titles: Record<LicensedComponent["source"], string> = {
      native: t("adafin.about.section_player"),
      font: t("adafin.about.section_fonts"),
      cocoapods: t("adafin.about.section_ios"),
      npm: t("adafin.about.section_npm"),
    };
    const upstream: Row = {
      key: "upstream",
      name: UPSTREAM_PROJECT.name,
      version: null,
      license: UPSTREAM_PROJECT.license,
    };
    const rows = licenseDocument().components.map((component, index) => ({
      ...component,
      key: index,
    }));
    return [
      { title: t("adafin.about.section_upstream"), data: [upstream] },
      ...SECTION_ORDER.map((source) => ({
        title: titles[source],
        data: rows.filter((row) => row.source === source) as Row[],
      })).filter((section) => section.data.length > 0),
    ];
  }, [t]);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => String(row.key)}
      contentInsetAdjustmentBehavior='automatic'
      initialNumToRender={30}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{
        paddingLeft: insets.left + 16,
        paddingRight: insets.right + 16,
        paddingBottom: insets.bottom + 32,
      }}
      renderSectionHeader={({ section }) => (
        <Text style={styles.sectionTitle}>{section.title}</Text>
      )}
      ItemSeparatorComponent={() => <View style={styles.separator} />}
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole='button'
          onPress={() => router.push(licenseHref(item.key))}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.name} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.detail} numberOfLines={1}>
            {[item.version, item.license].filter(Boolean).join(" · ")}
          </Text>
        </Pressable>
      )}
    />
  );
}

const styles = StyleSheet.create({
  sectionTitle: {
    marginTop: 24,
    marginBottom: 4,
    marginLeft: 16,
    fontSize: 12,
    color: "#8E8D91",
    textTransform: "uppercase",
  },
  row: {
    backgroundColor: "#171717",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowPressed: { backgroundColor: "#262626" },
  name: { fontSize: 15 },
  detail: { marginTop: 2, fontSize: 12, color: "#a3a3a3" },
  separator: { height: StyleSheet.hairlineWidth, backgroundColor: "#404040" },
});
