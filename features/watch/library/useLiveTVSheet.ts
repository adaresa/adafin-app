import { useCallback, useEffect, useState } from "react";
import { useTVLibrarySheet } from "@/hooks/useTVLibrarySheet";
import {
  type TVLibrarySheetState,
  tvLibrarySheetAtom,
} from "@/utils/atoms/tvLibrarySheet";
import { store } from "@/utils/store";

/** Opens a page's sheets, and keeps the open one current, so a pick shows in it at once. */
export const useLiveTVSheet = <Kind extends string>(
  /** Stable while what the sheets show is. */
  build: (kind: Kind) => NonNullable<TVLibrarySheetState>,
) => {
  const { openSheet } = useTVLibrarySheet();
  const [open, setOpen] = useState<Kind | null>(null);
  const live = useCallback(
    (kind: Kind) => ({ ...build(kind), onClose: () => setOpen(null) }),
    [build],
  );

  useEffect(() => {
    if (open) store.set(tvLibrarySheetAtom, live(open));
  }, [open, live]);

  return useCallback(
    (kind: Kind) => {
      setOpen(kind);
      openSheet(live(kind));
    },
    [openSheet, live],
  );
};
