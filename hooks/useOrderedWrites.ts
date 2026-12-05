import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { markExpectedError } from "@/utils/errors";

type Options = {
  /**
   * Each write carries the earlier ones (it replaces everything): an earlier
   * failure is left to the later write. Otherwise each failure is said.
   */
  laterCarriesEarlier: boolean;
  onFailure: (error: unknown) => void;
  /** A deliberate server answer, not reported as a defect. */
  expected?: (error: unknown) => boolean;
};

/**
 * Optimistic writes to data the server answers in full, one at a time in
 * order through a mutation scope. A read on its way is dropped when a write
 * starts, and an answer shows only once no write waits behind it. When the
 * last write fails, the data reverts to the server's and is read again.
 */
export const useOrderedWrites = <T>(
  key: readonly unknown[],
  { laterCarriesEarlier, onFailure, expected }: Options,
) => {
  const queryClient = useQueryClient();
  // What the server last said while writes are on their way.
  const confirmed = useRef<T | undefined>(undefined);

  const run = useMutation({
    mutationKey: key,
    scope: { id: key.join(" ") },
    mutationFn: async (change: () => Promise<T>) => {
      try {
        return await change();
      } catch (error) {
        throw expected?.(error) ? markExpectedError(error) : error;
      }
    },
  });

  const waiting = () => queryClient.isMutating({ mutationKey: key });

  return async (
    optimistic: ((current: T | undefined) => T) | undefined,
    change: () => Promise<T>,
  ): Promise<void> => {
    await queryClient.cancelQueries({ queryKey: key });
    if (waiting() === 0) confirmed.current = queryClient.getQueryData<T>(key);
    if (optimistic) queryClient.setQueryData<T>(key, optimistic);
    try {
      const saved = await run.mutateAsync(change);
      confirmed.current = saved;
      if (waiting() === 0) queryClient.setQueryData(key, saved);
    } catch (error) {
      if (waiting() > 0) {
        // The later write's answer shows what the server has.
        if (!laterCarriesEarlier) onFailure(error);
        return;
      }
      queryClient.setQueryData(key, confirmed.current);
      onFailure(error);
      // The server may have kept part of it: the snapshot stands in until it answers.
      void queryClient.invalidateQueries({ queryKey: key });
    }
  };
};
