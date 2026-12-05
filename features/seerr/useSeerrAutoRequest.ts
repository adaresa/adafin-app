import { useEffect, useRef, useState } from "react";

type SeerrAutoRequestParams = {
  enabled: boolean;
  // The sheet must never open under a pushed screen.
  isFocused: boolean;
  isFetchedAfterMount: boolean;
  isFetching: boolean;
  // A failed fetch leaves stale cached details in place.
  isError: boolean;
  offersRequest: boolean;
  refetch: () => unknown;
  onOpen: () => void;
};

// Opens the season picker once per arrival, only on details fetched since the
// page became visible: the picker keeps the snapshot it opens with, so stale
// cache would strand it. Settles once per mount, opened or not.
export const useSeerrAutoRequest = ({
  enabled,
  isFocused,
  isFetchedAfterMount,
  isFetching,
  isError,
  offersRequest,
  refetch,
  onOpen,
}: SeerrAutoRequestParams) => {
  const settledRef = useRef(false);
  const wasUnfocusedRef = useRef(false);
  // Counts blurs and unmounts, so a stale refetch's finally leaves the
  // awaiting flag to the fresh one.
  const refetchGenerationRef = useRef(0);
  const [awaitingFocusRefetch, setAwaitingFocusRefetch] = useState(false);
  // The gate is this ref, the state only retriggers: on the commit focus
  // returns both effects run in one flush, before the state lands.
  const awaitingRefetchRef = useRef(false);

  useEffect(
    () => () => {
      refetchGenerationRef.current += 1;
    },
    [],
  );

  // On focus regain, refetch and open only on what that fetch brings back.
  useEffect(() => {
    if (!isFocused) {
      if (!settledRef.current) wasUnfocusedRef.current = true;
      refetchGenerationRef.current += 1;
      awaitingRefetchRef.current = false;
      setAwaitingFocusRefetch(false);
      return;
    }
    if (wasUnfocusedRef.current && enabled && !settledRef.current) {
      wasUnfocusedRef.current = false;
      const generation = ++refetchGenerationRef.current;
      awaitingRefetchRef.current = true;
      setAwaitingFocusRefetch(true);
      void Promise.resolve(refetch())
        // isError surfaces it; unhandled it is a stackless crash report.
        .catch(() => {})
        .finally(() => {
          if (refetchGenerationRef.current === generation) {
            awaitingRefetchRef.current = false;
            setAwaitingFocusRefetch(false);
          }
        });
    }
  }, [enabled, isFocused, refetch]);

  useEffect(() => {
    if (
      settledRef.current ||
      !enabled ||
      !isFocused ||
      awaitingRefetchRef.current ||
      !isFetchedAfterMount ||
      isFetching ||
      isError
    )
      return;
    settledRef.current = true;
    if (offersRequest) onOpen();
  }, [
    enabled,
    isFocused,
    awaitingFocusRefetch,
    isFetchedAfterMount,
    isFetching,
    isError,
    offersRequest,
    onOpen,
  ]);
};
