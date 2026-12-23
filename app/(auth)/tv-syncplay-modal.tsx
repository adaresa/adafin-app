import { useAtomValue } from "jotai";
import { TVSyncPlaySheet } from "@/features/syncplay/TVSyncPlaySheet";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { tvSyncPlayModalAtom } from "@/utils/atoms/tvSyncPlayModal";

/**
 * SyncPlay on TV, as a panel over the page it was opened from. A route and
 * not an overlay: only a route gets the remote's back button.
 */
export default function TVSyncPlayModal() {
  const seed = useAtomValue(tvSyncPlayModalAtom);
  const { close } = useTVPanelRoute(tvSyncPlayModalAtom);
  return <TVSyncPlaySheet seed={seed} onClose={close} />;
}
