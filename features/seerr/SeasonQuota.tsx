import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";
import { quotaFill, seasonQuotaText } from "@/features/seerr/quota";

export interface SeasonQuotaProps {
  remaining: number;
  limit?: number;
  days?: number;
  /** Seasons a request needs when the quota left falls short of them. */
  overLimit?: number;
  restricted?: boolean;
}

/** How many seasons may still be asked for. */
export function SeasonQuota({
  remaining,
  limit,
  days,
  overLimit,
  restricted,
}: SeasonQuotaProps) {
  const { t } = useTranslation();
  const spent = remaining <= 0 || restricted || overLimit !== undefined;
  const words = seasonQuotaText(t, { remaining, limit, days, overLimit });
  return (
    <View>
      <View style={styles.line}>
        <TideText
          variant='secondary'
          style={[styles.status, spent && { color: tide.waiting }]}
        >
          {words.status}
        </TideText>
        {words.period ? (
          <TideText variant='secondary' color='text2'>
            {words.period}
          </TideText>
        ) : null}
      </View>
      <View style={styles.track}>
        <View
          style={[
            styles.fill,
            {
              width: `${quotaFill(limit, remaining) * 100}%`,
              backgroundColor: spent ? tide.waiting : tide.accent,
            },
          ]}
        />
      </View>
      {words.required ? (
        <TideText variant='secondary' color='text2' style={styles.required}>
          {words.required}
        </TideText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    columnGap: 12,
  },
  status: { flexShrink: 1 },
  track: {
    height: sizes.progressHeight,
    borderRadius: sizes.progressHeight / 2,
    marginTop: 8,
    overflow: "hidden",
    backgroundColor: tide.track,
  },
  fill: { height: "100%", borderRadius: sizes.progressHeight / 2 },
  required: { marginTop: 8 },
});
