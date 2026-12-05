import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  useWatchlistForm,
  WatchlistForm,
} from "@/components/watchlists/WatchlistForm";
import useRouter from "@/hooks/useAppRouter";
import { useDismissKeyboardOnLeave } from "@/hooks/useDismissKeyboardOnLeave";
import { useCreateWatchlist } from "@/hooks/useWatchlistMutations";

export default function CreateWatchlistScreen() {
  useDismissKeyboardOnLeave();
  const { t } = useTranslation();
  const router = useRouter();
  const createWatchlist = useCreateWatchlist();
  const form = useWatchlistForm();
  const { name, description, isPublic, allowedItemType, defaultSortOrder } =
    form;

  const handleCreate = useCallback(async () => {
    if (!name.trim()) return;

    try {
      await createWatchlist.mutateAsync({
        name: name.trim(),
        description: description.trim() || undefined,
        isPublic,
        allowedItemType,
        defaultSortOrder,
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
    createWatchlist,
    router,
  ]);

  return (
    <WatchlistForm
      form={form}
      autoFocus
      onSubmit={handleCreate}
      pending={createWatchlist.isPending}
      submitIcon='add'
      submitLabel={t("watchlists.create_button")}
    />
  );
}
