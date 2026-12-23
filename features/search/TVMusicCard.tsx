import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { FC } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";

/** An artist, album, song or playlist: a square cover with its name under it. */
export const TVMusicCard: FC<{
  item: BaseItemDto;
  uri?: string;
  width: number;
  onPress: () => void;
  onLongPress?: () => void;
}> = ({ item, uri, width, onPress, onLongPress }) => {
  const { t } = useTranslation();
  const detail =
    item.Type === "Playlist"
      ? t("music.song_count", { count: item.ChildCount ?? 0 })
      : item.Type === "MusicArtist"
        ? undefined
        : item.AlbumArtist || item.Artists?.join(", ");
  return (
    <View style={{ width }}>
      <TVArtworkButton
        width={width}
        aspectRatio={1}
        onPress={onPress}
        onLongPress={onLongPress}
        accessibilityLabel={[item.Name, detail].filter(Boolean).join(", ")}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={StyleSheet.absoluteFill}
            contentFit='cover'
          />
        ) : (
          <View style={styles.placeholder}>
            <TideIcon
              name={item.Type === "MusicArtist" ? "person" : "music"}
              size={scaleSize(72)}
              color={tide.text3}
            />
          </View>
        )}
      </TVArtworkButton>
      <View style={styles.text}>
        <TVText variant='caption' numberOfLines={1} style={styles.title}>
          {item.Name}
        </TVText>
        {detail ? (
          <TVText variant='caption' color='text2' numberOfLines={1}>
            {detail}
          </TVText>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  placeholder: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { marginTop: scaleSize(16), gap: scaleSize(2) },
  title: { fontWeight: "600" },
});
