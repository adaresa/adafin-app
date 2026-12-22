import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { SheetHeader } from "@/design/components/SheetHeader";
import useRouter from "@/hooks/useAppRouter";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";
import { useDeletePlaylist } from "@/hooks/usePlaylistMutations";
import { MusicSheet, SheetAction } from "./MusicSheet";

interface Props {
  open: boolean;
  setOpen: (open: boolean) => void;
  playlist: BaseItemDto | null;
}

export function PlaylistOptionsSheet({ open, setOpen, playlist }: Props) {
  const router = useRouter();
  const { t } = useTranslation();
  const deletePlaylist = useDeletePlaylist();
  const confirmDelete = useConfirmDelete();

  const handleDelete = useCallback(() => {
    if (!playlist?.Id) return;
    confirmDelete({
      title: t("music.playlists.delete_playlist"),
      message: t("music.playlists.delete_confirm", { name: playlist.Name }),
      onConfirm: () => {
        deletePlaylist.mutate(
          { playlistId: playlist.Id! },
          {
            onSuccess: () => {
              setOpen(false);
              router.back();
            },
          },
        );
      },
    });
  }, [playlist, deletePlaylist, setOpen, router, t, confirmDelete]);

  if (!playlist) return null;
  return (
    <MusicSheet open={open} setOpen={setOpen}>
      <SheetHeader
        title={playlist.Name ?? undefined}
        onClose={() => setOpen(false)}
      />
      <SheetAction
        icon='trash'
        danger
        busy={deletePlaylist.isPending}
        label={t("music.playlists.delete_playlist")}
        onPress={handleDelete}
      />
    </MusicSheet>
  );
}
