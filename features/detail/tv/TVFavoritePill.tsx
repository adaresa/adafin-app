import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useTranslation } from "react-i18next";
import { TVPill } from "@/components/tv/TVPill";
import { useFavorite } from "@/hooks/useFavorite";

export function TVFavoritePill({
  item,
  hasTVPreferredFocus,
}: {
  item: BaseItemDto;
  /** For a page without a Play button. */
  hasTVPreferredFocus?: boolean;
}) {
  const { t } = useTranslation();
  const { isFavorite, toggleFavorite } = useFavorite(item);
  return (
    <TVPill
      icon={isFavorite ? "favoriteFilled" : "favorite"}
      label={t("adafin.detail.favorite")}
      accessibilityLabel={t(
        isFavorite
          ? "adafin.detail.unfavorite_hint"
          : "adafin.detail.favorite_hint",
      )}
      onPress={toggleFavorite}
      hasTVPreferredFocus={hasTVPreferredFocus}
    />
  );
}
