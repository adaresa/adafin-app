import { useMutation } from "@tanstack/react-query";
import { createApiWithCustomHeaders } from "@/utils/jellyfin/createApi";
import { writeInfoLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { addServerToList } from "@/utils/secureCredentials";
import { clearTVDiscoverySafely } from "@/utils/tvDiscovery/sync";
import type { Server, SessionEnv } from "./types";

/** Picking the server to sign in to, before there is a session. */
export function useServerSelection({ jellyfin, setApi }: SessionEnv) {
  const discoverServers = async (url: string): Promise<Server[]> => {
    const servers =
      await jellyfin?.discovery.getRecommendedServerCandidates(url);
    return servers?.map((server) => ({ address: server.address })) || [];
  };

  const setServerMutation = useMutation({
    mutationFn: async (server: Server) => {
      clearTVDiscoverySafely();
      const apiInstance =
        jellyfin && createApiWithCustomHeaders(jellyfin, server.address);

      if (!apiInstance?.basePath) throw new Error("Failed to connect");

      writeInfoLog(`Server set: ${server.address}`);
      setApi(apiInstance);
      storage.set("serverUrl", server.address);
    },
    onSuccess: async (_, server) => {
      addServerToList(server.address);
    },
    onError: (error) => {
      console.error("Failed to set server:", error);
    },
  });

  const removeServerMutation = useMutation({
    mutationFn: async () => {
      clearTVDiscoverySafely();
      storage.remove("serverUrl");
      setApi(null);
    },
    onError: (error) => {
      console.error("Failed to remove server:", error);
    },
  });

  return { discoverServers, setServerMutation, removeServerMutation };
}
