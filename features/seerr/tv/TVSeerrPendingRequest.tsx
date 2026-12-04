import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Text } from "@/components/common/Text";
import { TVButton } from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";

interface TVSeerrPendingRequestProps {
  requestedByName: string;
  onApprove: () => void;
  onDecline: () => void;
}

/** Who asked, and Approve / Decline, for a manager. */
export function TVSeerrPendingRequest({
  requestedByName,
  onApprove,
  onDecline,
}: TVSeerrPendingRequestProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  return (
    <View style={{ marginBottom: 24 }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginBottom: 12,
        }}
      >
        <Ionicons name='person-outline' size={18} color='#9CA3AF' />
        <Text
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginLeft: 8,
          }}
        >
          {t("seerr.requested_by", { user: requestedByName })}
        </Text>
      </View>

      <View style={{ flexDirection: "row", gap: 16 }}>
        <TVButton onPress={onApprove} variant='secondary'>
          <Ionicons
            name='checkmark'
            size={22}
            color='#FFFFFF'
            style={{ marginRight: 8 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "600",
              color: "#FFFFFF",
            }}
          >
            {t("seerr.approve")}
          </Text>
        </TVButton>

        <TVButton onPress={onDecline} variant='secondary'>
          <Ionicons
            name='close'
            size={22}
            color='#FFFFFF'
            style={{ marginRight: 8 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "600",
              color: "#FFFFFF",
            }}
          >
            {t("seerr.decline")}
          </Text>
        </TVButton>
      </View>
    </View>
  );
}
