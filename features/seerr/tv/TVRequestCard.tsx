import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVArtworkButton } from "@/components/tv/TVArtworkButton";
import { TVText } from "@/components/tv/TVText";
import { CardImage } from "@/design/components/CardImage";
import { ProgressBar } from "@/design/components/ProgressBar";
import { aspect } from "@/design/space";
import { TV_EPISODE_WIDTH } from "@/features/detail/tv/TVEpisodeCard";
import { requestRowState } from "@/features/search/requestStatus";
import type { MediaRequest } from "@/features/seerr/types";
import { useSeerrRequestCard } from "@/features/seerr/useSeerrRequestCard";
import { spoken } from "@/utils/media/format";
import { scaleSize } from "@/utils/scaleSize";
import { TVRequestStatus } from "./TVRequestStatus";

/** A request: what was asked for, by whom where that may be seen, and where it stands. */
export const TVRequestCard: React.FC<{
  request: MediaRequest;
  onPress: (id: number, mediaType: string) => void;
}> = ({ request, onPress }) => {
  const { t } = useTranslation();
  const {
    details,
    current,
    mediaType,
    download,
    requester,
    seasons,
    title,
    imageUrl,
  } = useSeerrRequestCard(request);

  // The card's own width while its title loads, so the row does not jump.
  if (!details) return <View style={styles.card} />;

  const state = requestRowState(current);
  const line = [
    seasons.length > 0
      ? t("adafin.search.request_seasons", {
          count: seasons.length,
          seasons: seasons.join(", "),
        })
      : undefined,
    requester,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <View style={styles.card}>
      <TVArtworkButton
        width={TV_EPISODE_WIDTH}
        aspectRatio={aspect.landscape}
        onPress={() => onPress(details.id, mediaType)}
        accessibilityLabel={spoken(
          title,
          line,
          t(`adafin.search.status.${state}`),
        )}
      >
        <CardImage
          image={{ uri: imageUrl, aspect: aspect.landscape, fit: "fill" }}
          placeholder={title}
        />
        {download !== undefined ? (
          <ProgressBar fraction={download} onImage style={styles.progress} />
        ) : null}
      </TVArtworkButton>
      <View style={styles.text}>
        <TVText variant='caption' numberOfLines={1} style={styles.title}>
          {title}
        </TVText>
        {line ? (
          <TVText variant='caption' color='text2' numberOfLines={1}>
            {line}
          </TVText>
        ) : null}
        <View style={styles.status}>
          <TVRequestStatus state={state} />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { width: TV_EPISODE_WIDTH },
  text: { marginTop: scaleSize(16), gap: scaleSize(2) },
  title: { fontWeight: "600" },
  status: { marginTop: scaleSize(8) },
  progress: {
    position: "absolute",
    left: scaleSize(16),
    right: scaleSize(16),
    bottom: scaleSize(16),
    height: scaleSize(6),
  },
});
