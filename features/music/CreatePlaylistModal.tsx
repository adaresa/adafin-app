import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, StyleSheet } from "react-native";
import { Button } from "@/design/components/Button";
import { SheetHeader } from "@/design/components/SheetHeader";
import { layout } from "@/design/space";
import { useCreatePlaylist } from "@/hooks/usePlaylistMutations";
import { MusicField } from "./MusicField";
import { MusicSheet } from "./MusicSheet";

interface Props {
  open: boolean;
  setOpen: (open: boolean) => void;
  /** Put in the new playlist. */
  initialTrackId?: string;
}

export function CreatePlaylistModal({ open, setOpen, initialTrackId }: Props) {
  const { t } = useTranslation();
  const createPlaylist = useCreatePlaylist();
  const [name, setName] = useState("");

  useEffect(() => {
    if (open) setName("");
  }, [open]);

  const close = useCallback(
    (next: boolean) => {
      if (!next) Keyboard.dismiss();
      setOpen(next);
    },
    [setOpen],
  );

  const create = async () => {
    const trimmed = name.trim();
    if (!trimmed || createPlaylist.isPending) return;
    try {
      await createPlaylist.mutateAsync({
        name: trimmed,
        trackIds: initialTrackId ? [initialTrackId] : undefined,
      });
      close(false);
    } catch {
      // The mutation says what went wrong; the name stays for another try.
    }
  };

  return (
    <MusicSheet open={open} setOpen={close}>
      <SheetHeader
        title={t("music.playlists.new_playlist")}
        onClose={() => close(false)}
      />
      <MusicField
        placeholder={t("music.playlists.playlist_name")}
        value={name}
        onChangeText={setName}
        autoFocus
        onSubmitEditing={create}
      />
      <Button
        label={
          createPlaylist.isPending
            ? t("music.playlists.creating")
            : t("music.playlists.create")
        }
        onPress={create}
        disabled={!name.trim() || createPlaylist.isPending}
        style={styles.button}
      />
    </MusicSheet>
  );
}

const styles = StyleSheet.create({
  button: { marginHorizontal: layout.screenMargin, marginTop: 16 },
});
