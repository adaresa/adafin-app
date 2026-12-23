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

/**
 * The header of an album, artist or playlist: a detail page's, holding Cast,
 * and the page's options when it has some.
 */
export function useMusicHeader(
  title: string | null | undefined,
  onOptionsPress?: () => void,
) {
  const { t } = useTranslation();
  const castOffered = useCastOffered();
  const showCast = Boolean(Chromecast && castOffered);
  const headerRight = useCallback(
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
  const buttons = Number(showCast) + Number(Boolean(onOptionsPress));
  return useDetailHeader(title, buttons > 0 ? headerRight : null, buttons);
}
