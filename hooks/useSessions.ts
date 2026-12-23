import { getSessionApi } from "@jellyfin/sdk/lib/utils/api/session-api";
import { useQuery } from "@tanstack/react-query";
import { useAtom, useAtomValue } from "jotai";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";

export interface useSessionsProps {
  refetchInterval: number;
  activeWithinSeconds: number;
}

export const useSessions = ({
  refetchInterval = 5 * 1000,
  activeWithinSeconds = 360,
}: useSessionsProps) => {
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);

  const { data, isLoading } = useQuery({
    queryKey: ["sessions"],
    queryFn: async () => {
      if (!api || !user?.Policy?.IsAdministrator) {
        return [];
      }
      const response = await getSessionApi(api).getSessions({
        activeWithinSeconds: activeWithinSeconds,
      });

      // A reverse proxy can answer with a non-array body, passed through as-is.
      const sessions = Array.isArray(response.data) ? response.data : [];
      const result = sessions
        .filter((s) => s.NowPlayingItem)
        .sort((a, b) =>
          (b.NowPlayingItem?.Name ?? "").localeCompare(
            a.NowPlayingItem?.Name ?? "",
          ),
        );

      return result;
    },
    refetchInterval: refetchInterval,
  });

  return { sessions: data, isLoading };
};

/** The devices this account may control: its own, and for some accounts others'. */
export const useControllableSessions = () => {
  const api = useAtomValue(apiAtom);
  const userId = useAtomValue(userAtom)?.Id;

  const { data, isLoading, isError } = useQuery({
    queryKey: ["controllableSessions", userId],
    queryFn: async () => {
      if (!api || !userId) return [];
      const response = await getSessionApi(api).getSessions({
        controllableByUserId: userId,
      });
      // Same proxy caveat as useSessions above.
      return Array.isArray(response.data) ? response.data : [];
    },
    refetchInterval: 5 * 1000,
  });

  return { sessions: data, isLoading, isError };
};
