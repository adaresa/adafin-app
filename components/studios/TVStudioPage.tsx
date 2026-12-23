import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVSizes } from "@/constants/TVSizes";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useStudioItems } from "@/hooks/useStudioItems";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";

export const TVStudioPage: React.FC<{ studioId: string }> = ({ studioId }) => {
  const { t } = useTranslation();
  const width = useScaledTVSizes().posters.poster;
  const router = useRouter();
  const { showItemActions } = useTVItemActionModal();
  const { studio, items, isLoading, loadMore } = useStudioItems(studioId);
  const open = useCallback(
    (item: BaseItemDto) =>
      router.push(getItemNavigation(item, "(search)") as any),
    [router],
  );

  return (
    <TVPage testID='studio-grid' onEndReached={loadMore}>
      <TVText variant='title' numberOfLines={1}>
        {studio?.Name}
      </TVText>
      {isLoading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : items.length === 0 ? (
        <TVPageNote title={t("search.no_results")} />
      ) : (
        <TVGrid>
          {items.map((item, index) => (
            <TVPosterCard
              key={item.Id}
              item={item}
              width={width}
              onPress={open}
              onLongPress={showItemActions}
              hasTVPreferredFocus={index === 0}
            />
          ))}
        </TVGrid>
      )}
    </TVPage>
  );
};
