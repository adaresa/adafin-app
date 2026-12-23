import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import type { FC } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  StyleSheet,
  TVFocusGuideView,
  View,
} from "react-native";
import { TVPill } from "@/components/tv/TVPill";
import { TVText } from "@/components/tv/TVText";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";
import { useSlowWait } from "./controls/CenterControls";
import { useClosePlayer } from "./controls/PlayerTopBar";
import { TVPlayerTitle } from "./controls/tv/TVPlayerTitle";
import { PlayerBackdrop } from "./PlayerStates";

/** Before there is a stream to play: the artwork, the title and a spinner. Back leaves. */
export const TVPlayerLoading: FC<{ item: BaseItemDto | null }> = ({ item }) => {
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
      {item ? (
        <View style={styles.title}>
          <TVPlayerTitle item={item} />
        </View>
      ) : null}
    </View>
  );
};

export const TVPlayerError: FC<{
  item: BaseItemDto | null;
  title?: string;
  message: string;
  onRetry: () => void;
}> = ({ item, title, message, onRetry }) => {
  const { t } = useTranslation();
  const close = useClosePlayer();
  return (
    <View style={styles.screen}>
      <PlayerBackdrop item={item} />
      <TVFocusGuideView autoFocus style={[styles.center, styles.message]}>
        <TideIcon name='warning' size={scaleSize(64)} color={tide.text2} />
        <TVText variant='display'>{title ?? t("player.error_title")}</TVText>
        <TVText color='textBody' style={styles.words}>
          {message}
        </TVText>
        <TVPill
          icon='restart'
          label={t("player.try_again")}
          onPress={onRetry}
          hasTVPreferredFocus
        />
        <TVPill label={t("player.go_back")} onPress={close} />
      </TVFocusGuideView>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, backgroundColor: tide.reader },
  center: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    gap: scaleSize(24),
    backgroundColor: withAlpha(tide.reader, 0.4),
  },
  words: { maxWidth: scaleSize(900), textAlign: "center" },
  title: {
    position: "absolute",
    left: scaleSize(96),
    right: scaleSize(96),
    bottom: scaleSize(96),
    flexDirection: "row",
  },
});
