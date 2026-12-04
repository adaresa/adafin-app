import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { Text } from "@/components/common/Text";
import {
  TVButton,
  TVFavoriteButton,
  TVPlayedButton,
  TVRefreshButton,
} from "@/components/tv";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { TVSyncPlayButton } from "@/features/syncplay/TVSyncPlayButton";
import { scaleSize } from "@/utils/scaleSize";

interface TVItemActionRowProps {
  item: BaseItemDto;
  playable: boolean;
  onPlay: () => void;
  hasProgress: boolean;
  remainingTime: string | null;
  inSyncPlayGroup: boolean;
  isOffline: boolean;
  versionItem: BaseItemDto | null | undefined;
  isVersionPending: boolean;
}

/** Play, favorite, played, refresh and SyncPlay. */
export function TVItemActionRow({
  item,
  playable,
  onPlay,
  hasProgress,
  remainingTime,
  inSyncPlayGroup,
  isOffline,
  versionItem,
  isVersionPending,
}: TVItemActionRowProps) {
  const { t } = useTranslation();
  const typography = useScaledTVTypography();

  return (
    <View
      style={{
        flexDirection: "row",
        gap: scaleSize(16),
        marginBottom: scaleSize(20),
      }}
    >
      {playable && (
        <TVButton onPress={onPlay} hasTVPreferredFocus variant='primary'>
          <Ionicons
            name='play'
            size={scaleSize(28)}
            color='#000000'
            style={{ marginRight: scaleSize(10) }}
          />
          <Text
            style={{
              fontSize: typography.callout,
              fontWeight: "bold",
              color: "#000000",
            }}
          >
            {hasProgress
              ? `${remainingTime} ${t("item_card.left")}`
              : t("common.play")}
          </Text>
          {/* In a group this button plays for everyone in it. */}
          {inSyncPlayGroup && !isOffline && (
            <Ionicons
              name='people'
              size={scaleSize(26)}
              color='#000000'
              style={{ marginLeft: scaleSize(10) }}
            />
          )}
        </TVButton>
      )}
      {/* Exactly one element asks for the initial focus: Play when it is
          there, otherwise the first button left in the row. */}
      <TVFavoriteButton item={item} hasTVPreferredFocus={!playable} />
      <TVPlayedButton item={versionItem ?? item} disabled={isVersionPending} />
      <TVRefreshButton itemId={item.Id} />
      {!isOffline && item.Type !== "Program" && (
        <TVSyncPlayButton items={[item]} title={item.Name} />
      )}
    </View>
  );
}
