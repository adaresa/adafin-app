import { useAtomValue } from "jotai";
import { useEffect } from "react";
import { TVLibrarySheet } from "@/features/watch/TVLibrarySheet";
import { useTVPanelRoute } from "@/hooks/useTVPanelRoute";
import { tvLibrarySheetAtom } from "@/utils/atoms/tvLibrarySheet";
import { store } from "@/utils/store";

// Covered by features/watch/TVLibrarySheet.test.tsx.
export default function TVLibrarySheetModal() {
  // However the route goes away, the page is told: it keeps the sheet current while it is open.
  // Read on opening, because closing empties the atom.
  useEffect(() => store.get(tvLibrarySheetAtom)?.onClose, []);
  const { close } = useTVPanelRoute(tvLibrarySheetAtom);
  const sheet = useAtomValue(tvLibrarySheetAtom);
  return sheet ? <TVLibrarySheet sheet={sheet} onClose={close} /> : null;
}
