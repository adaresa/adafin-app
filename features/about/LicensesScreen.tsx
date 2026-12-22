import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { SectionList, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ListItem } from "@/components/list/ListItem";
import { UPSTREAM_PROJECT } from "@/constants/Identity";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";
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
      style={styles.screen}
      sections={sections}
      keyExtractor={(row) => String(row.key)}
      contentInsetAdjustmentBehavior='automatic'
      initialNumToRender={30}
      stickySectionHeadersEnabled={false}
      contentContainerStyle={{
        paddingLeft: insets.left + layout.screenMargin,
        paddingRight: insets.right + layout.screenMargin,
        paddingBottom: insets.bottom + 32,
      }}
      renderSectionHeader={({ section }) => (
        <TideText
          variant='secondary'
          color='text2'
          style={styles.sectionTitle}
          accessibilityRole='header'
        >
          {section.title}
        </TideText>
      )}
      renderItem={({ item, index, section }) => (
        <View
          style={[
            styles.card,
            index === 0 && styles.cardTop,
            index === section.data.length - 1 && styles.cardBottom,
          ]}
        >
          {index > 0 ? <View style={styles.separator} /> : null}
          <ListItem
            title={item.name}
            subtitle={[item.version, item.license].filter(Boolean).join(" · ")}
            onPress={() => router.push(licenseHref(item.key))}
            showArrow
          />
        </View>
      )}
    />
  );
}

// ListGroup's card, drawn a row at a time: the list is too long to render whole.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  sectionTitle: {
    marginTop: layout.sectionGapAbove,
    marginLeft: 4,
    marginBottom: layout.sectionGapBelow,
    fontWeight: "500",
  },
  card: {
    backgroundColor: tide.surface,
    borderLeftWidth: hairline.width,
    borderRightWidth: hairline.width,
    borderColor: hairline.color,
    overflow: "hidden",
  },
  cardTop: {
    borderTopWidth: hairline.width,
    borderTopLeftRadius: radii.group,
    borderTopRightRadius: radii.group,
  },
  cardBottom: {
    borderBottomWidth: hairline.width,
    borderBottomLeftRadius: radii.group,
    borderBottomRightRadius: radii.group,
  },
  separator: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 16,
  },
});
