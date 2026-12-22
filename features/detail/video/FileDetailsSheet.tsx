import type { MediaSourceInfo } from "@jellyfin/sdk/lib/generated-client/models";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { TideText } from "@/design/components/TideText";
import { fileDetailRows } from "./fileDetails";

/** The file's size, picture and tracks, from a video page's More menu. */
export function FileDetailsSheet({ source }: { source: MediaSourceInfo }) {
  const { t } = useTranslation();
  return (
    <SheetScrollView>
      <TideText variant='sectionTitle' accessibilityRole='header'>
        {t("adafin.detail.menu.file_details")}
      </TideText>
      {fileDetailRows(t, source).map((row) => (
        <View key={row.label} style={styles.row} accessible>
          <TideText variant='bodySmall' color='text2' style={styles.label}>
            {row.label}
          </TideText>
          <View style={styles.values}>
            {row.values.map((value, index) => (
              <TideText
                key={`${index}-${value}`}
                variant='bodySmall'
                tabular
                style={styles.value}
              >
                {value}
              </TideText>
            ))}
          </View>
        </View>
      ))}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 16, paddingTop: 14 },
  label: { width: 104 },
  values: { flex: 1, gap: 6 },
  value: { textAlign: "right" },
});
