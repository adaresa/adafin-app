import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import {
  HeaderButton,
  HeaderButtonGroup,
} from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { useCastOffered } from "@/features/casting/useCastOffered";
import { useDetailHeader } from "@/features/detail/useDetailHeader";

// Cast is off on TV.
const Chromecast = Platform.isTV ? null : require("@/components/Chromecast");

/** The see-through header of an album, artist or playlist: Cast, and its options when it has some. */
export function useMusicHeader(onOptionsPress?: () => void) {
  const { t } = useTranslation();
  const castOffered = useCastOffered();
  const showCast = Boolean(Chromecast && castOffered);
  const buttons = useCallback(
    () => (
      <HeaderButtonGroup>
        {showCast && <Chromecast.Chromecast />}
        {onOptionsPress && (
          <HeaderButton
            onPress={onOptionsPress}
            accessibilityRole='button'
            accessibilityLabel={t("music.playlist_options")}
          >
            <HeaderIcon name='more' />
          </HeaderButton>
        )}
      </HeaderButtonGroup>
    ),
    [showCast, onOptionsPress, t],
  );
  // With no button, no group: iOS draws a pill around an empty one.
  useDetailHeader(showCast || onOptionsPress ? buttons : null);
}
