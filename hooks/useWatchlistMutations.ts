import { useMutation } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { t } from "i18next";
import { useAtomValue } from "jotai";
import { toast } from "sonner-native";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { createStreamystatsApi } from "@/utils/streamystats/api";
import type {
  CreateWatchlistRequest,
  StreamystatsWatchlist,
  UpdateWatchlistRequest,
} from "@/utils/streamystats/types";

/**
 * What a failed call says to the user: the server's own message when it sent
 * one, else `fallback`, in the app's language. Axios rejects an HTTP error
 * with an English message of its own, which is not the server's.
 */
const errorMessage = (error: Error, fallback: string): string => {
  if (isAxiosError(error)) {
    const sent = (error.response?.data as { error?: unknown } | undefined)
      ?.error;
    return typeof sent === "string" && sent ? sent : fallback;
  }
  return error.message || fallback;
};

/** A Streamystats client getter that throws when Streamystats is not set up. */
const useStreamystatsClient = () => {
  const api = useAtomValue(apiAtom);
  const { settings } = useSettings();
  return () => {
    if (!settings?.streamyStatsServerUrl || !api?.accessToken) {
      throw new Error(t("watchlists.not_configured_title"));
    }
    return createStreamystatsApi({
      serverUrl: settings.streamyStatsServerUrl,
      jellyfinToken: api.accessToken,
    });
  };
};

const checked = <R extends { error?: string }>(response: R): R => {
  if (response.error) {
    throw new Error(response.error);
  }
  return response;
};

type WatchlistItemVariables = {
  watchlistId: number;
  itemId: string;
  watchlistName?: string;
};

const invalidateWatchlistItem = (
  queryClient: ReturnType<typeof useNetworkAwareQueryClient>,
  { watchlistId, itemId }: WatchlistItemVariables,
) => {
  for (const queryKey of [
    ["streamystats", "watchlists"],
    ["streamystats", "watchlist", watchlistId],
    ["streamystats", "watchlistItems", watchlistId],
    ["streamystats", "itemInWatchlists", itemId],
  ]) {
    queryClient.invalidateQueries({ queryKey });
  }
};

export const useCreateWatchlist = () => {
  const client = useStreamystatsClient();
  const queryClient = useNetworkAwareQueryClient();

  const mutation = useMutation({
    mutationFn: async (
      data: CreateWatchlistRequest,
    ): Promise<StreamystatsWatchlist> =>
      checked(await client().createWatchlist(data)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["streamystats", "watchlists"],
      });
      toast.success(t("watchlists.toasts.created"));
    },
    onError: (error: Error) => {
      toast.error(errorMessage(error, t("watchlists.toasts.create_failed")));
    },
  });

  return mutation;
};

export const useUpdateWatchlist = () => {
  const client = useStreamystatsClient();
  const queryClient = useNetworkAwareQueryClient();

  const mutation = useMutation({
    mutationFn: async ({
      watchlistId,
      data,
    }: {
      watchlistId: number;
      data: UpdateWatchlistRequest;
    }): Promise<StreamystatsWatchlist> =>
      checked(await client().updateWatchlist(watchlistId, data)).data,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({
        queryKey: ["streamystats", "watchlists"],
      });
      queryClient.invalidateQueries({
        queryKey: ["streamystats", "watchlist", variables.watchlistId],
      });
      toast.success(t("watchlists.toasts.updated"));
    },
    onError: (error: Error) => {
      toast.error(errorMessage(error, t("watchlists.toasts.update_failed")));
    },
  });

  return mutation;
};

export const useDeleteWatchlist = () => {
  const client = useStreamystatsClient();
  const queryClient = useNetworkAwareQueryClient();

  const mutation = useMutation({
    mutationFn: async (watchlistId: number): Promise<void> => {
      checked(await client().deleteWatchlist(watchlistId));
    },
    onSuccess: (_data, watchlistId) => {
      queryClient.invalidateQueries({
        queryKey: ["streamystats", "watchlists"],
      });
      queryClient.removeQueries({
        queryKey: ["streamystats", "watchlist", watchlistId],
      });
      toast.success(t("watchlists.toasts.deleted"));
    },
    onError: (error: Error) => {
      toast.error(errorMessage(error, t("watchlists.toasts.delete_failed")));
    },
  });

  return mutation;
};

export const useAddToWatchlist = () => {
  const client = useStreamystatsClient();
  const queryClient = useNetworkAwareQueryClient();

  const mutation = useMutation({
    mutationFn: async ({
      watchlistId,
      itemId,
    }: WatchlistItemVariables): Promise<void> => {
      checked(await client().addWatchlistItem(watchlistId, itemId));
    },
    onSuccess: (_data, variables) => {
      invalidateWatchlistItem(queryClient, variables);
      if (variables.watchlistName) {
        toast.success(
          t("watchlists.toasts.added_to", { name: variables.watchlistName }),
        );
      } else {
        toast.success(t("watchlists.toasts.added"));
      }
    },
    onError: (error: Error) => {
      toast.error(errorMessage(error, t("watchlists.toasts.add_failed")));
    },
  });

  return mutation;
};

export const useRemoveFromWatchlist = () => {
  const client = useStreamystatsClient();
  const queryClient = useNetworkAwareQueryClient();

  const mutation = useMutation({
    mutationFn: async ({
      watchlistId,
      itemId,
    }: WatchlistItemVariables): Promise<void> => {
      checked(await client().removeWatchlistItem(watchlistId, itemId));
    },
    onSuccess: (_data, variables) => {
      invalidateWatchlistItem(queryClient, variables);
      if (variables.watchlistName) {
        toast.success(
          t("watchlists.toasts.removed_from", {
            name: variables.watchlistName,
          }),
        );
      } else {
        toast.success(t("watchlists.toasts.removed"));
      }
    },
    onError: (error: Error) => {
      toast.error(errorMessage(error, t("watchlists.toasts.remove_failed")));
    },
  });

  return mutation;
};
