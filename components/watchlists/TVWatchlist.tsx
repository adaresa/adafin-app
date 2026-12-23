import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVGrid, TVPage } from "@/components/tv/TVPage";
import { TVPageNote } from "@/components/tv/TVPageNote";
import { TVPosterCard } from "@/components/tv/TVPosterCard";
import { TVText } from "@/components/tv/TVText";
import { useScaledTVPosterSizes } from "@/constants/TVPosterSizes";
import { tide } from "@/design/colors";
import useRouter from "@/hooks/useAppRouter";
import { useTVItemActionModal } from "@/hooks/useTVItemActionModal";
import {
  useWatchlistDetailQuery,
  useWatchlistItemsQuery,
} from "@/hooks/useWatchlists";
import { scaleSize } from "@/utils/scaleSize";

/** One watchlist on the TV. It is put together on the phone. */
export function TVWatchlist({ id }: { id?: number }) {
  const { t } = useTranslation();
  const router = useRouter();
  const width = useScaledTVPosterSizes().poster;
  const { showItemActions } = useTVItemActionModal();
  const { data: watchlist, isLoading } = useWatchlistDetailQuery(id);
  const { data: items, isLoading: itemsLoading } = useWatchlistItemsQuery(id);

  return (
    <TVPage>
      {isLoading || itemsLoading ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : !watchlist ? (
        <TVPageNote title={t("watchlists.not_found")} />
      ) : (
        <>
          <View style={styles.head}>
            <TVText variant='title' numberOfLines={1}>
              {watchlist.name}
            </TVText>
            {watchlist.description ? (
              <TVText color='text2' numberOfLines={2}>
                {watchlist.description}
              </TVText>
            ) : null}
          </View>
          {items?.length ? (
            <TVGrid>
              {items.map((item, index) => (
                <TVPosterCard
                  key={item.Id}
                  item={item}
                  width={width}
                  onPress={() =>
                    router.push(getItemNavigation(item, "(home)") as any)
                  }
                  onLongPress={showItemActions}
                  hasTVPreferredFocus={index === 0}
                />
              ))}
            </TVGrid>
          ) : (
            <TVPageNote title={t("watchlists.empty_watchlist")} />
          )}
        </>
      )}
    </TVPage>
  );
}

const styles = StyleSheet.create({
  head: { gap: scaleSize(8), maxWidth: scaleSize(1200) },
});
