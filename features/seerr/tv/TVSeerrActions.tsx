import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { View, type ViewInstance } from "react-native";
import { Text } from "@/components/common/Text";
import { TVButton } from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { SeerrRequestIcon } from "@/features/seerr/SeerrRequestIcon";
import { MediaType } from "@/features/seerr/types";

interface TVSeerrActionsProps {
  mediaType: MediaType | undefined;
  hasJellyfinMedia: boolean;
  offersRequest: boolean;
  requestMore: boolean;
  /** Seerr's media id, which an issue is reported against. */
  issueMediaId: number | undefined;
  onPlay: () => void;
  onRequest: () => void;
  onOpenSeasonSelect: () => void;
  onReportIssue: (mediaId: number) => void;
  setPlayButtonRef: (ref: ViewInstance | null) => void;
}

/** Play, request and report an issue. */
export function TVSeerrActions({
  mediaType,
  hasJellyfinMedia,
  offersRequest,
  requestMore,
  issueMediaId,
  onPlay,
  onRequest,
  onOpenSeasonSelect,
  onReportIssue,
  setPlayButtonRef,
}: TVSeerrActionsProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  return (
    <View
      style={{
        flexDirection: "row",
        gap: 16,
        marginBottom: 24,
      }}
    >
      {hasJellyfinMedia && (
        <TVButton
          onPress={onPlay}
          hasTVPreferredFocus
          variant='primary'
          refSetter={setPlayButtonRef}
        >
          <Ionicons
            name='play'
            size={28}
            color='#000000'
            style={{ marginRight: 10 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "bold",
              color: "#000000",
            }}
          >
            {t("common.play")}
          </Text>
        </TVButton>
      )}

      {/* Seerr's one request button (RequestButton), as on the phone: a
          series picks its seasons in the season sheet. */}
      {offersRequest && (
        <TVButton
          onPress={mediaType === MediaType.TV ? onOpenSeasonSelect : onRequest}
          variant='secondary'
          hasTVPreferredFocus={!hasJellyfinMedia}
          refSetter={!hasJellyfinMedia ? setPlayButtonRef : undefined}
          scaleAmount={1.01}
        >
          <View style={{ marginRight: 8 }}>
            <SeerrRequestIcon size={24} color='#FFFFFF' />
          </View>
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "bold",
              color: "#FFFFFF",
            }}
          >
            {requestMore ? t("seerr.request_more") : t("seerr.request_button")}
          </Text>
        </TVButton>
      )}

      {/* Report an issue in Seerr's yellow, as on the phone, shaped like the
          buttons beside it. */}
      {hasJellyfinMedia && issueMediaId !== undefined && (
        <TVButton variant='warning' onPress={() => onReportIssue(issueMediaId)}>
          <Ionicons
            name='warning-outline'
            size={24}
            color='#FFFFFF'
            style={{ marginRight: 8 }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "bold",
              color: "#FFFFFF",
            }}
          >
            {t("seerr.report_issue_button")}
          </Text>
        </TVButton>
      )}
    </View>
  );
}
