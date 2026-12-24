import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { SectionHeader } from "@/design/components/SectionHeader";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";
import type { MovieDetails, TvDetails } from "@/features/seerr/types";
import { useDetailFacts } from "./useDetailFacts";

/** What else is known about a title. */
const DetailFacts = ({ details }: { details?: MovieDetails | TvDetails }) => {
  const { t } = useTranslation();
  const rows = useDetailFacts(details);
  if (rows.length === 0) return null;

  return (
    <View>
      <SectionHeader title={t("seerr.details")} />
      <View style={styles.group}>
        {rows.map((row, index) => (
          <View key={row.title}>
            {index > 0 ? <View style={styles.separator} /> : null}
            <View style={styles.row} accessible>
              <TideText variant='bodySmall' color='text2' style={styles.title}>
                {row.title}
              </TideText>
              <View style={styles.lines}>
                {row.lines.map((entry) => (
                  <View key={entry.text} style={styles.line}>
                    <TideText variant='bodySmall' style={styles.value}>
                      {entry.text}
                    </TideText>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  group: {
    marginHorizontal: layout.screenMargin,
    borderRadius: radii.group,
    backgroundColor: tide.surface,
  },
  separator: {
    height: hairline.width,
    marginLeft: 14,
    backgroundColor: hairline.color,
  },
  row: {
    flexDirection: "row",
    gap: 16,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  title: { maxWidth: "45%" },
  lines: { flex: 1, alignItems: "flex-end", gap: 3 },
  line: { flexDirection: "row", alignItems: "center", gap: 7 },
  value: { flexShrink: 1, textAlign: "right" },
});

export default DetailFacts;
