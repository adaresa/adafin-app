import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Text } from "@/components/common/Text";
import { SeerrStatusColors, SheetColors } from "@/constants/Colors";
import { tide } from "@/design/colors";
import { quotaFill, seasonQuotaText } from "@/features/seerr/quota";

interface Props {
  remaining: number;
  limit?: number;
  days?: number;
  // Seasons a request needs when the quota left falls short of them.
  overLimit?: number;
  restricted?: boolean;
}

export const SeasonQuota: React.FC<Props> = ({
  remaining,
  limit,
  days,
  overLimit,
  restricted,
}) => {
  const { t } = useTranslation();
  const spent = remaining <= 0 || restricted || overLimit !== undefined;
  const tint = spent ? SeerrStatusColors.pending : tide.accentText;
  const words = seasonQuotaText(t, { remaining, limit, days, overLimit });

  return (
    <View>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text
          style={{
            fontSize: 13,
            fontWeight: "600",
            color: spent ? SeerrStatusColors.pending : undefined,
          }}
        >
          {words.status}
        </Text>
        {words.period && (
          <Text style={{ fontSize: 13, color: SheetColors.secondaryText }}>
            {words.period}
          </Text>
        )}
      </View>
      <View
        style={{
          height: 4,
          borderRadius: 2,
          marginTop: 6,
          overflow: "hidden",
          backgroundColor: SheetColors.group,
        }}
      >
        <View
          style={{
            height: "100%",
            width: `${quotaFill(limit, remaining) * 100}%`,
            backgroundColor: tint,
            borderRadius: 2,
          }}
        />
      </View>
      {words.required && (
        <Text
          style={{
            marginTop: 6,
            fontSize: 13,
            color: SheetColors.secondaryText,
          }}
        >
          {words.required}
        </Text>
      )}
    </View>
  );
};
