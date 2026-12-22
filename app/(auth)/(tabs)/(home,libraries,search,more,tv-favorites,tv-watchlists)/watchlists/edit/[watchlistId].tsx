import { useLocalSearchParams } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Loader } from "@/components/Loader";
import {
  useWatchlistForm,
  WatchlistForm,
} from "@/components/watchlists/WatchlistForm";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";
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
      <View style={styles.state}>
        <Loader />
      </View>
    );
  }

  if (!watchlist) {
    return (
      <View style={styles.state}>
        <EmptyState title={t("watchlists.not_found")} />
      </View>
    );
  }

  return (
    <WatchlistForm
      form={form}
      onSubmit={handleSave}
      pending={updateWatchlist.isPending}
      submitLabel={t("watchlists.save_button")}
    />
  );
}

const styles = StyleSheet.create({
  state: { flex: 1, justifyContent: "center", backgroundColor: tide.sheet },
});
