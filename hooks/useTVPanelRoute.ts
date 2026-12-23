import type { WritableAtom } from "jotai";
import { useCallback, useEffect, useRef } from "react";
import useRouter from "@/hooks/useAppRouter";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { store } from "@/utils/store";
import { createSubmission } from "@/utils/submission";
import { keepTVFocusOpener } from "@/utils/tvFocusReturn";

/**
 * What every panel route does besides its own rows: it closes once, empties
 * its atom, and gives the focus back to what opened it.
 */
export function useTVPanelRoute<T>(
  atom: WritableAtom<T | null, [T | null], void>,
  /** Back within the panel; true when it was used up there. */
  onBack?: () => boolean,
) {
  const router = useRouter();
  const submission = useRef(createSubmission()).current;

  useEffect(() => keepTVFocusOpener(), []);
  useEffect(() => {
    submission.show();
    return () => {
      submission.dismiss();
      store.set(atom, null);
    };
  }, [submission, atom]);

  // Once: an answer that comes after the user closed the panel would close
  // the screen under it.
  const close = useCallback(() => {
    if (!submission.dismiss()) return;
    store.set(atom, null);
    router.back();
  }, [router, submission, atom]);

  useTVBackPress(() => {
    if (!onBack?.()) close();
    return true;
  }, [close, onBack]);

  return { submission, close };
}
