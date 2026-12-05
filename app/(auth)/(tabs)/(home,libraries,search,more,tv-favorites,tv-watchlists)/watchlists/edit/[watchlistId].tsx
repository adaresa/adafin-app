import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";
import { Text } from "@/components/common/Text";
import {
  useWatchlistForm,
  WatchlistForm,
} from "@/components/watchlists/WatchlistForm";
import useRouter from "@/hooks/useAppRouter";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";
import { useUpdateWatchlist } from "@/hooks/useWatchlistMutations";
import { useWatchlistDetailQuery } from "@/hooks/useWatchlists";

export default function EditWatchlistScreen() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();
  const router = useRouter();
  const { watchlistId } = useLocalSearchParams<{ watchlistId: string }>();
  const watchlistIdNum = watchlistId
    ? Number.parseInt(watchlistId, 10)
    : undefined;

  const { data: watchlist, isLoading } =
    useWatchlistDetailQuery(watchlistIdNum);
  const updateWatchlist = useUpdateWatchlist();

  const form = useWatchlistForm(watchlist);
  const { name, description, isPublic, allowedItemType, defaultSortOrder } =
    form;

  const handleSave = useCallback(async () => {
    if (!name.trim() || !watchlistIdNum) return;

    try {
      await updateWatchlist.mutateAsync({
        watchlistId: watchlistIdNum,
        data: {
          name: name.trim(),
          description: description.trim() || undefined,
          isPublic,
          allowedItemType,
          defaultSortOrder,
        },
      });
      router.back();
    } catch {
      // Error handled by mutation
    }
  }, [
    name,
    description,
    isPublic,
    allowedItemType,
    defaultSortOrder,
    watchlistIdNum,
    updateWatchlist,
    router,
  ]);

  if (isLoading) {
    return (
      <View
        className='flex-1 items-center justify-center'
        style={{ backgroundColor: "#171717" }}
      >
        <ActivityIndicator size='large' />
      </View>
    );
  }

  if (!watchlist) {
    return (
      <View
        className='flex-1 items-center justify-center px-8'
        style={{ backgroundColor: "#171717" }}
      >
        <Text className='text-lg text-neutral-400'>
          {t("watchlists.not_found")}
        </Text>
      </View>
    );
  }

  return (
    <WatchlistForm
      form={form}
      onSubmit={handleSave}
      pending={updateWatchlist.isPending}
      submitIcon='checkmark'
      submitLabel={t("watchlists.save_button")}
    />
  );
}
