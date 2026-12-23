import { useAtomValue } from "jotai";
import { useCallback, useEffect, useRef, useState } from "react";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { TVSheetTiming } from "@/constants/TVSheet";
import useRouter from "@/hooks/useAppRouter";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import {
  type TVOptionItem,
  type TVOptionPage,
  tvOptionModalAtom,
} from "@/utils/atoms/tvOptionModal";
import { deferToMicrotask } from "@/utils/deferToMicrotask";
import { store } from "@/utils/store";
import { createSubmission } from "@/utils/submission";
import { keepTVFocusOpener } from "@/utils/tvFocusReturn";

// Spec: hooks/useTVOptionModal.test.tsx. It cannot sit next to this file,
// Expo Router turns everything under app/ into a route.
export default function TVOptionModal() {
  const router = useRouter();
  const modalState = useAtomValue(tvOptionModalAtom);

  const [isReady, setIsReady] = useState(false);
  /** A page opened from a row of the first one. */
  const [page, setPage] = useState<TVOptionPage | null>(null);
  // Android TV can deliver one remote select twice in the same JS batch: the
  // panel closes once, or the second router.back() pops the screen under it.
  const submission = useRef(createSubmission()).current;
  /** A choice that opens another page. */
  const afterClosing = useRef<(() => void) | null>(null);

  useEffect(() => keepTVFocusOpener(), []);

  useEffect(() => {
    submission.show();
    const timer = setTimeout(
      () => setIsReady(true),
      TVSheetTiming.contentDelayMs,
    );
    return () => {
      clearTimeout(timer);
      submission.dismiss();
      store.set(tvOptionModalAtom, null);
      // The page under the panel hears that it is in front again in the same
      // commit as this, and takes no push before that (see useAppRouter).
      const open = afterClosing.current;
      if (open) setTimeout(() => void deferToMicrotask(open), 0);
    };
  }, [submission]);

  const handleClose = useCallback(() => {
    if (!submission.dismiss()) return;
    store.set(tvOptionModalAtom, null);
    router.back();
  }, [router, submission]);

  useTVBackPress(() => {
    if (page) {
      setPage(null);
    } else {
      handleClose();
    }
    return true;
  }, [handleClose, page]);

  // No modal state (not in normal use): just go back.
  if (!modalState) {
    return null;
  }

  const { title, options, onSelect } = page ?? modalState;

  const handlePick = (option: TVOptionItem) => {
    if (option.page) {
      setPage(option.page);
      return;
    }
    if (!submission.dismiss()) return;
    if (modalState.deferApplyUntilDismissed) {
      // onSelect navigates, and a push or replace fired while this modal is
      // the active route would be swallowed: it runs once the panel is gone.
      afterClosing.current = () => onSelect(option.value);
      store.set(tvOptionModalAtom, null);
      router.back();
      return;
    }
    // State-only callers run before closing, so the re-render happens while the
    // modal is up; after dismissal it would yank TV focus. The guard is spent
    // already, so the panel closes even when the choice throws.
    try {
      onSelect(option.value);
    } finally {
      store.set(tvOptionModalAtom, null);
      router.back();
    }
  };

  return (
    <TVSidePanel title={title}>
      {isReady ? (
        <TVOptionList
          // Mounted anew for each page: the focus starts on its own chosen row.
          key={page ? page.title : "first"}
          options={options}
          onPick={handlePick}
        />
      ) : null}
    </TVSidePanel>
  );
}
