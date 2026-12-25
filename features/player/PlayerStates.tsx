import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import type { FC } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide, withAlpha } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { duration } from "@/design/motion";
import { useReduceMotion } from "@/design/useReduceMotion";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { useSlowWait } from "./controls/CenterControls";
import { PlayerTopBar, useClosePlayer } from "./controls/PlayerTopBar";

const DIM = 0.55;

/** The title's artwork, dimmed, until the first frame: never a black screen. */
export const PlayerBackdrop: FC<{ item: BaseItemDto | null }> = ({ item }) => {
  const api = useAtomValue(apiAtom);
  const { width } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const uri = item
    ? getItemImageUrl(api, item, "backdrop", { width: Math.round(width) })
    : null;
  return (
    <View style={styles.backdrop} pointerEvents='none'>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          cachePolicy='memory-disk'
          transition={reduceMotion ? 0 : duration.base}
        />
      ) : null}
      <View style={styles.dim} />
    </View>
  );
};

/** Before there is a stream to play: the artwork, the title, and the way out. */
export const PlayerLoading: FC<{ item: BaseItemDto | null }> = ({ item }) => {
  const { t } = useTranslation();
  const slow = useSlowWait(true);
  return (
    <View style={styles.screen}>
      <PlayerBackdrop item={item} />
      <View
        style={styles.center}
        accessible
        accessibilityLabel={t("player.loading")}
      >
        {slow ? <ActivityIndicator size='large' color={tide.text} /> : null}
      </View>
      <View style={styles.top}>
        <PlayerTopBar item={item ?? {}} />
      </View>
    </View>
  );
};

export const PlayerError: FC<{
  item: BaseItemDto | null;
  title?: string;
  message: string;
  onRetry: () => void;
}> = ({ item, title, message, onRetry }) => {
  const { t } = useTranslation();
  const close = useClosePlayer();
  return (
    <View style={styles.screen} accessibilityViewIsModal>
      <PlayerBackdrop item={item} />
      <View style={[styles.center, styles.message]}>
        <TideIcon name='warning' size={30} color={tide.text2} />
        <TideText
          variant='sectionTitle'
          accessibilityRole='header'
          style={styles.centered}
        >
          {title ?? t("player.error_title")}
        </TideText>
        <TideText variant='bodySmall' color='textBody' style={styles.centered}>
          {message}
        </TideText>
        <View style={styles.actions}>
          <Button label={t("player.try_again")} onPress={onRetry} />
          <Button
            variant='quiet'
            label={t("player.go_back")}
            onPress={() => close()}
          />
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: tide.reader },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: tide.reader },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: withAlpha(tide.reader, DIM),
  },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    gap: 12,
    padding: 24,
    backgroundColor: withAlpha(tide.reader, 0.4),
  },
  centered: { textAlign: "center", maxWidth: 420 },
  actions: { width: "100%", maxWidth: 320, gap: 12, marginTop: 12 },
  top: { position: "absolute", top: 0, left: 0, right: 0 },
});
