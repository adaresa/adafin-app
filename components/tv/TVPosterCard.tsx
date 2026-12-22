import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import React, { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Easing,
  Pressable,
  View,
  type ViewInstance,
  type ViewStyle,
} from "react-native";
import { ProgressBar } from "@/components/common/ProgressBar";
import { Image } from "@/components/common/ServerImage";
import { Text } from "@/components/common/Text";
import { WatchedIndicator } from "@/components/WatchedIndicator";
import { Colors } from "@/constants/Colors";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tailwindPalette } from "@/design/colors";
import { apiAtom } from "@/providers/JellyfinProvider";
import { resolveItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { isLiveBroadcast } from "@/utils/jellyfin/media/isLiveBroadcast";
import { scaleSize } from "@/utils/scaleSize";
import { runtimeTicksToMinutes } from "@/utils/time";

export interface TVPosterCardProps {
  item: BaseItemDto;
  /** vertical is 10:15, horizontal 16:9. */
  orientation?: "vertical" | "horizontal";
  showText?: boolean;
  showProgress?: boolean;
  showWatchedIndicator?: boolean;
  displayShowName?: boolean;

  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
  /** When true, the item remains focusable even when disabled (for navigation purposes) */
  focusableWhenDisabled?: boolean;

  isCurrent?: boolean;
  showPlayButton?: boolean;

  // Called with the card's item, so a row can give every card one function
  // instead of a new closure that re-renders the memoized card.
  onPress: ((item: BaseItemDto) => void) | (() => void);
  onLongPress?: ((item: BaseItemDto) => void) | (() => void);
  onFocus?: ((item: BaseItemDto) => void) | (() => void);
  onBlur?: ((item: BaseItemDto) => void) | (() => void);

  refSetter?: (ref: ViewInstance | null) => void;

  width?: number;

  style?: ViewStyle;

  glowColor?: "white" | "purple";

  scaleAmount?: number;

  imageUrlGetter?: (item: BaseItemDto) => string | undefined;

  /** For horizontal episodes, prefer the episode's own image over the series thumb */
  preferEpisodeImage?: boolean;

  overlay?: React.ReactNode;

  titleLines?: number;
}

const TVPosterCardComponent: React.FC<TVPosterCardProps> = ({
  item,
  orientation = "vertical",
  showText = true,
  showProgress = true,
  showWatchedIndicator = true,
  displayShowName = false,
  hasTVPreferredFocus = false,
  disabled = false,
  focusableWhenDisabled = false,
  isCurrent = false,
  showPlayButton = false,
  onPress,
  onLongPress,
  onFocus: onFocusProp,
  onBlur: onBlurProp,
  refSetter,
  width: customWidth,
  style,
  glowColor = "white",
  scaleAmount = 1.05,
  imageUrlGetter,
  preferEpisodeImage = false,
  overlay,
  titleLines = 3,
}) => {
  const api = useAtomValue(apiAtom);
  const posterSizes = useScaledTVPosterSizes();
  const typography = useScaledTVTypography();
  const { t } = useTranslation();

  const [focused, setFocused] = useState(false);
  const scale = useRef(new Animated.Value(1)).current;

  const width = useMemo(() => {
    if (customWidth) return customWidth;
    return orientation === "horizontal"
      ? posterSizes.episode
      : posterSizes.poster;
  }, [customWidth, orientation, posterSizes]);

  const aspectRatio = orientation === "horizontal" ? 16 / 9 : 10 / 15;

  const image = useMemo(() => {
    // A custom getter supplies a URL whose image the card cannot know.
    if (imageUrlGetter) {
      return { url: imageUrlGetter(item) ?? null, blurhash: undefined };
    }

    const resolved =
      orientation === "horizontal"
        ? resolveItemImageUrl(api, item, "wide", {
            width,
            height: width / aspectRatio,
            preferEpisodeImage,
          })
        : resolveItemImageUrl(api, item, "poster", { width });
    return { url: resolved?.url ?? null, blurhash: resolved?.ref.blurhash };
  }, [
    api,
    item,
    orientation,
    width,
    aspectRatio,
    imageUrlGetter,
    preferEpisodeImage,
  ]);
  const imageUrl = image.url;

  const animateTo = useCallback(
    (value: number) =>
      Animated.timing(scale, {
        toValue: value,
        duration: 150,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(),
    [scale],
  );

  const handlePress = useCallback(() => {
    onPress(item);
  }, [onPress, item]);

  const handleLongPress = useCallback(() => {
    onLongPress?.(item);
  }, [onLongPress, item]);

  const handleFocus = useCallback(() => {
    setFocused(true);
    animateTo(scaleAmount);
    onFocusProp?.(item);
  }, [animateTo, onFocusProp, item, scaleAmount]);

  const handleBlur = useCallback(() => {
    setFocused(false);
    animateTo(1);
    onBlurProp?.(item);
  }, [animateTo, onBlurProp, item]);

  const shadowColor =
    glowColor === "white" ? "#ffffff" : tailwindPalette.accent["500"];

  const renderSubtitle = () => {
    if (!showText) return null;

    if (item.Type === "Episode") {
      const season = item.ParentIndexNumber;
      const ep = item.IndexNumber;
      const episodeLabel =
        season !== undefined && ep !== undefined ? `S${season}:E${ep}` : null;
      const duration = item.RunTimeTicks
        ? runtimeTicksToMinutes(item.RunTimeTicks)
        : null;
      const textColor = displayShowName ? "#9CA3AF" : "#FFFFFF";
      // With the show name as the title, the episode name takes the duration's
      // slot. Without a SeriesName the title is already the episode name.
      const episodeNameSlot = item.SeriesName ? item.Name : null;
      const trailingText = displayShowName ? episodeNameSlot : duration;

      return (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: scaleSize(8),
          }}
        >
          {episodeLabel && (
            <Text
              style={{
                fontSize: typography.callout,
                color: textColor,
                fontWeight: "500",
              }}
            >
              {episodeLabel}
            </Text>
          )}
          {trailingText && (
            <>
              <Text style={{ fontSize: typography.callout, color: textColor }}>
                •
              </Text>
              <Text
                numberOfLines={1}
                style={{
                  fontSize: typography.callout,
                  color: textColor,
                  flexShrink: 1,
                }}
              >
                {trailingText}
              </Text>
            </>
          )}
        </View>
      );
    }

    if (item.Type === "Program" && item.ChannelName) {
      return (
        <Text
          numberOfLines={1}
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginTop: scaleSize(4),
          }}
        >
          {item.ChannelName}
        </Text>
      );
    }

    if (item.Type === "MusicAlbum") {
      const artist = item.AlbumArtist || item.Artists?.join(", ");
      if (artist) {
        return (
          <Text
            numberOfLines={1}
            style={{
              fontSize: typography.callout,
              color: "#9CA3AF",
              marginTop: scaleSize(4),
            }}
          >
            {artist}
          </Text>
        );
      }
    }

    if (item.Type === "Audio") {
      const artist = item.Artists?.join(", ") || item.AlbumArtist;
      if (artist) {
        return (
          <Text
            numberOfLines={1}
            style={{
              fontSize: typography.callout,
              color: "#9CA3AF",
              marginTop: scaleSize(4),
            }}
          >
            {artist}
          </Text>
        );
      }
    }

    if (item.Type === "Playlist" && item.ChildCount) {
      return (
        <Text
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginTop: scaleSize(4),
          }}
        >
          {item.ChildCount} tracks
        </Text>
      );
    }

    if (item.ProductionYear) {
      return (
        <Text
          numberOfLines={1}
          style={{
            fontSize: typography.callout,
            color: "#9CA3AF",
            marginTop: scaleSize(4),
          }}
        >
          {item.ProductionYear}
        </Text>
      );
    }

    return null;
  };

  const NowPlayingBadge = isCurrent ? (
    <View
      style={{
        position: "absolute",
        top: scaleSize(12),
        left: scaleSize(12),
        backgroundColor: "#FFFFFF",
        borderRadius: scaleSize(8),
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: scaleSize(12),
        paddingVertical: scaleSize(8),
        gap: scaleSize(6),
        zIndex: 10,
      }}
    >
      <Ionicons name='play' size={scaleSize(16)} color='#000000' />
      <Text
        style={{
          color: "#000000",
          fontSize: typography.callout,
          fontWeight: "700",
        }}
      >
        {t("player.now_playing")}
      </Text>
    </View>
  ) : null;

  // A Live TV program broadcast live. Top right, where the watched state of
  // library items sits: a program has none.
  const LiveBadge = isLiveBroadcast(item) ? (
    <View
      style={{
        position: "absolute",
        top: scaleSize(12),
        right: scaleSize(12),
        backgroundColor: Colors.live,
        borderRadius: scaleSize(8),
        paddingHorizontal: scaleSize(12),
        paddingVertical: scaleSize(6),
        zIndex: 10,
      }}
    >
      <Text
        style={{
          color: "#FFFFFF",
          fontSize: typography.callout,
          fontWeight: "700",
        }}
      >
        {t("player.live")}
      </Text>
    </View>
  ) : null;

  const PlayButtonOverlay = showPlayButton ? (
    <View
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Ionicons name='play-circle' size={scaleSize(56)} color='white' />
    </View>
  ) : null;

  const renderPosterImage = () => {
    if (!imageUrl) {
      return (
        <View
          style={{
            width,
            aspectRatio,
            borderRadius: scaleSize(24),
            backgroundColor: "#1a1a1a",
            borderWidth: scaleSize(2),
            borderColor: focused ? "#FFFFFF" : "transparent",
          }}
        >
          {overlay}
          {/* Without artwork the badge is what says what the card is. */}
          {LiveBadge}
        </View>
      );
    }

    return (
      <View
        style={{
          position: "relative",
          width,
          aspectRatio,
          borderRadius: scaleSize(24),
          overflow: "hidden",
          backgroundColor: "#1a1a1a",
          borderWidth: scaleSize(2),
          borderColor: focused ? "#FFFFFF" : "transparent",
        }}
      >
        <Image
          placeholder={{ blurhash: image.blurhash }}
          key={item.Id}
          source={{ uri: imageUrl }}
          recyclingKey={item.Id}
          cachePolicy='memory-disk'
          contentFit='cover'
          style={{
            width: "100%",
            height: "100%",
          }}
        />
        {PlayButtonOverlay}
        {NowPlayingBadge}
        {LiveBadge}
        {overlay}
        {showWatchedIndicator && <WatchedIndicator item={item} />}
        {showProgress && <ProgressBar item={item} />}
      </View>
    );
  };

  const renderTitle = () => {
    if (!showText) return null;

    if (item.Type === "Episode") {
      // SeriesName is absent, or empty, on some episode payloads; keep a title
      // either way.
      const title = displayShowName ? item.SeriesName || item.Name : item.Name;
      return (
        <Text
          numberOfLines={displayShowName ? 1 : 2}
          style={{
            fontSize: typography.callout,
            color: "#FFFFFF",
            marginTop: scaleSize(4),
            fontWeight: "500",
          }}
        >
          {title}
        </Text>
      );
    }

    if (item.Type === "MusicArtist") {
      return (
        <Text
          numberOfLines={2}
          style={{
            fontSize: typography.callout,
            color: "#FFFFFF",
            textAlign: "center",
          }}
        >
          {item.Name}
        </Text>
      );
    }

    return (
      <Text
        numberOfLines={titleLines}
        style={{
          fontSize: typography.callout,
          color: "#FFFFFF",
          marginTop: scaleSize(4),
          fontWeight: "500",
        }}
      >
        {item.Name}
      </Text>
    );
  };

  return (
    <View
      style={[
        {
          width,
          opacity: isCurrent
            ? 0.75
            : disabled && !focusableWhenDisabled
              ? 0.5
              : 1,
        },
        style,
      ]}
    >
      <Pressable
        ref={refSetter}
        onPress={handlePress}
        onLongPress={onLongPress ? handleLongPress : undefined}
        onFocus={handleFocus}
        onBlur={handleBlur}
        hasTVPreferredFocus={hasTVPreferredFocus && !disabled}
        disabled={disabled && !focusableWhenDisabled}
        focusable={!disabled || focusableWhenDisabled}
      >
        <Animated.View
          style={{
            transform: [{ scale }],
            shadowColor,
            shadowOffset: { width: 0, height: 0 },
            shadowOpacity: focused ? 0.3 : 0,
            shadowRadius: focused ? scaleSize(12) : 0,
          }}
        >
          {renderPosterImage()}
        </Animated.View>
      </Pressable>

      {showText && (
        <View
          style={{ marginTop: scaleSize(12), paddingHorizontal: scaleSize(4) }}
        >
          {item.Type === "Episode" && !displayShowName ? (
            <>
              {renderSubtitle()}
              {renderTitle()}
            </>
          ) : (
            <>
              {renderTitle()}
              {renderSubtitle()}
            </>
          )}
        </View>
      )}
    </View>
  );
};

export const TVPosterCard: React.FC<TVPosterCardProps> = React.memo(
  TVPosterCardComponent,
);
