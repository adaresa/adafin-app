import { Ionicons } from "@expo/vector-icons";
import { type BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import React, { useCallback, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SheetModal } from "@/components/common/SheetModal";
import { Text } from "@/components/common/Text";
import {
  renderSheetBackdrop,
  useCloseOnSheetDismiss,
} from "@/features/music/sheet";
import useRouter from "@/hooks/useAppRouter";
import { useConfirmDelete } from "@/hooks/useConfirmDelete";
import { useDeletePlaylist } from "@/hooks/usePlaylistMutations";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";

interface Props {
  open: boolean;
  setOpen: (open: boolean) => void;
  playlist: BaseItemDto | null;
}

export const PlaylistOptionsSheet: React.FC<Props> = ({
  open,
  setOpen,
  playlist,
}) => {
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const deletePlaylist = useDeletePlaylist();
  const confirmDelete = useConfirmDelete();

  const snapPoints = useMemo(() => ["25%"], []);

  const handleDismissed = useSheetOpenState(bottomSheetModalRef, open);

  const handleSheetChanges = useCloseOnSheetDismiss(setOpen);

  const handleDeletePlaylist = useCallback(() => {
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
    <SheetModal
      ref={bottomSheetModalRef}
      onDismiss={handleDismissed}
      index={0}
      snapPoints={snapPoints}
      onChange={handleSheetChanges}
      backdropComponent={renderSheetBackdrop}
      handleIndicatorStyle={{
        backgroundColor: "white",
      }}
      backgroundStyle={{
        backgroundColor: "#171717",
      }}
    >
      <BottomSheetView
        style={{
          flex: 1,
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
          paddingBottom: insets.bottom,
        }}
      >
        <View className='flex-col rounded-xl overflow-hidden bg-neutral-800'>
          <TouchableOpacity
            onPress={handleDeletePlaylist}
            className='flex-row items-center px-4 py-3.5'
          >
            <Ionicons name='trash-outline' size={22} color='#ef4444' />
            <Text className='text-red-500 ml-4 text-base'>
              {t("music.playlists.delete_playlist")}
            </Text>
          </TouchableOpacity>
        </View>
      </BottomSheetView>
    </SheetModal>
  );
};
