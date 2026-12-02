import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/common/Text";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { ADAFIN_SOURCE_URL } from "@/constants/Identity";
import useRouter from "@/hooks/useAppRouter";
import { licenseDocument, licenseHref } from "./licenseData";

/**
 * The notice the iOS video player's licence asks for. MPVKit (mpv and FFmpeg
 * built with GPL options) is linked into the iPhone app, so the app as
 * distributed falls under the GPL-3.0: recipients must be told so, get the
 * licence text, and learn where the corresponding source is.
 */
export function PlayerNoticeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const components = useMemo(
    () =>
      licenseDocument()
        .components.map((component, index) => ({ component, index }))
        .filter(({ component }) => component.source === "native"),
    [],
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
        <Text style={styles.paragraph}>{t("adafin.about.player_uses")}</Text>
        <Text style={styles.paragraph}>
          {t("adafin.about.player_gpl", { url: ADAFIN_SOURCE_URL })}
        </Text>
        <Text style={styles.paragraph}>
          {t("adafin.about.player_warranty")}
        </Text>

        <ListGroup title={t("adafin.about.player_components")}>
          {components.map(({ component, index }) => (
            <ListItem
              key={component.name}
              title={component.name}
              subtitle={component.license}
              onPress={() => router.push(licenseHref(index))}
              showArrow
            />
          ))}
        </ListGroup>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 96 },
  paragraph: {
    fontSize: 15,
    lineHeight: 21,
    marginHorizontal: 4,
    marginBottom: 16,
  },
});
