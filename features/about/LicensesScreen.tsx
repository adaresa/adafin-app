import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, SectionList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import useRouter from "@/hooks/useAppRouter";
import {
  type LicensedComponent,
  licenseDocument,
  licenseHref,
} from "./licenseData";

type Row = { component: LicensedComponent; index: number };

const SECTION_ORDER: LicensedComponent["source"][] = [
  "native",
  "cocoapods",
  "npm",
];

/** Every third-party component in this build, each opening its licence. */
export function LicensesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const sections = useMemo(() => {
    const titles: Record<LicensedComponent["source"], string> = {
      native: t("adafin.about.section_player"),
      cocoapods: t("adafin.about.section_ios"),
      npm: t("adafin.about.section_npm"),
    };
    const rows = licenseDocument().components.map(
      (component, index): Row => ({ component, index }),
    );
    return SECTION_ORDER.map((source) => ({
      title: titles[source],
      data: rows.filter((row) => row.component.source === source),
    })).filter((section) => section.data.length > 0);
  }, [t]);

  return (
    <SectionList
      sections={sections}
      keyExtractor={(row) => String(row.index)}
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
          onPress={() => router.push(licenseHref(item.index))}
          style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
        >
          <Text style={styles.name} numberOfLines={2}>
            {item.component.name}
          </Text>
          <Text style={styles.detail} numberOfLines={1}>
            {[item.component.version, item.component.license]
              .filter(Boolean)
              .join(" · ")}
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
