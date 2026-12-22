import { Ionicons } from "@expo/vector-icons";
import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client";
import { useTranslation } from "react-i18next";
import { HeaderButton } from "@/components/common/HeaderButton";
import { tide } from "@/design/colors";
import { HeaderDisc } from "@/design/components/TabHeader";
import { syncPlayQueueIds } from "@/features/syncplay/queueItems";
import { useSyncPlaySheet } from "@/features/syncplay/useSyncPlaySheet";
import { useSyncPlay } from "@/providers/SyncPlayProvider";

interface Props {
  /** What this page shows: a video, or the episodes of a season or show. */
  items?: (BaseItemDto | null | undefined)[];
  title?: string | null;
  /** In a tab root's round disc, and only in a group: a video's More menu starts one. */
  disc?: boolean;
}

/** Header entry to SyncPlay, lit in a group; a new group queues what the page shows. Nothing plays until Play. */
export function SyncPlayButton({ items, title, disc = false }: Props) {
  const { t } = useTranslation();
  const openSyncPlay = useSyncPlaySheet();
  const { group, available } = useSyncPlay();

  if (!available || (disc && !group)) return null;
  const button = (
    <HeaderButton
      testID='syncplay-open'
      accessibilityRole='button'
      accessibilityLabel={t("syncplay.title")}
      accessibilityHint={t("syncplay.description")}
      onPress={() => {
        const ids = syncPlayQueueIds(items ?? []);
        openSyncPlay(ids.length ? { ids, title: title ?? "" } : undefined);
      }}
    >
      <Ionicons
        name={group ? "people" : "people-outline"}
        size={24}
        color={group ? tide.accentText : "white"}
      />
    </HeaderButton>
  );
  return disc ? <HeaderDisc>{button}</HeaderDisc> : button;
}
