import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { BlurView } from "expo-blur";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { AwardsBadge } from "@/components/AwardsBadge";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { GenreTags } from "@/components/GenreTags";
import { TVMetadataBadges } from "@/components/tv";
import { TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO } from "@/constants/TVDetailLayout";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { scaleSize } from "@/utils/scaleSize";

interface TVItemSummaryProps {
  item: BaseItemDto;
  logoUrl: string | null | undefined;
  year: number | null | undefined;
  duration: string | null;
  playable: boolean;
  windowWidth: number;
}

/** Logo or title, episode line, badges, genres, overview. */
export function TVItemSummary({
  item,
  logoUrl,
  year,
  duration,
  playable,
  windowWidth,
}: TVItemSummaryProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  return (
    <>
      {logoUrl ? (
        <Image
          source={{ uri: logoUrl }}
          style={{
            height: scaleSize(150),
            width: "80%",
            marginBottom: scaleSize(24),
          }}
          contentFit='contain'
          contentPosition='left'
        />
      ) : (
        <Text
          style={{
            fontSize: typography.display,
            fontWeight: "bold",
            color: "#FFFFFF",
            marginBottom: scaleSize(20),
          }}
          numberOfLines={2}
        >
          {item.Name}
        </Text>
      )}

      {item.Type === "Episode" && (
        <View style={{ marginBottom: scaleSize(16) }}>
          <Text
            style={{
              fontSize: typography.title,
              color: "#FFFFFF",
              fontWeight: "600",
            }}
          >
            {item.SeriesName}
          </Text>
          <Text
            style={{
              fontSize: typography.body,
              color: "white",
              marginTop: scaleSize(6),
            }}
          >
            S{item.ParentIndexNumber} E{item.IndexNumber} · {item.Name}
          </Text>
        </View>
      )}

      <TVMetadataBadges
        year={year}
        duration={duration}
        officialRating={item.OfficialRating}
        communityRating={item.CommunityRating}
        trailing={<AwardsBadge item={item} />}
      />

      {item.Genres && item.Genres.length > 0 && (
        <View style={{ marginBottom: scaleSize(24) }}>
          <GenreTags genres={item.Genres} />
        </View>
      )}

      {item.Overview && (
        <BlurView
          intensity={10}
          tint='light'
          style={{
            borderRadius: scaleSize(8),
            overflow: "hidden",
            maxWidth: windowWidth * TV_DETAIL_OVERVIEW_MAX_WIDTH_RATIO,
            marginBottom: scaleSize(24),
          }}
        >
          <View
            style={{
              padding: scaleSize(16),
              backgroundColor: "rgba(0,0,0,0.3)",
            }}
          >
            <Text
              style={{
                fontSize: typography.body,
                color: "#E5E7EB",
                lineHeight: scaleSize(32),
              }}
              numberOfLines={4}
            >
              {item.Overview}
            </Text>
          </View>
        </BlurView>
      )}

      {/* A Season, a Book or a folder can land on this page but has no
          stream: say so rather than offer a Play button and playback
          options that cannot work. */}
      {!playable && (
        <Text
          style={{
            fontSize: typography.callout,
            color: "#E5E7EB",
            marginBottom: scaleSize(20),
          }}
        >
          {t("player.unsupported_item_type")}
        </Text>
      )}
    </>
  );
}
