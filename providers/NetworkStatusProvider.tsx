import NetInfo from "@react-native-community/netinfo";
import { useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  SERVER_CHECK_CONFIRM_MS,
  SERVER_RECHECK_MAX_MS,
  SERVER_RECHECK_MIN_MS,
} from "@/constants/Network";
import { useAppActive } from "@/hooks/useAppActive";
import { apiAtom } from "@/providers/JellyfinProvider";
import {
  customHeadersVersionAtom,
  getJellyfinHeaders,
} from "@/utils/customHeaders";
import { onAppForeground } from "@/utils/onAppForeground";
import { jellyfinProbe } from "@/utils/serverUrl/probes/jellyfin";

interface NetworkStatusContextType {
  isConnected: boolean;
  serverConnected: boolean | null;
  loading: boolean;
  retryCheck: () => Promise<void>;
}

const NetworkStatusContext = createContext<NetworkStatusContextType | null>(
  null,
);

// /System/Info/Public, not a HEAD on the root: subpath proxies, auth-gated web roots and
// HEAD-blocking setups fail the root while the API works.
export async function checkApiReachable(basePath?: string): Promise<boolean> {
  if (!basePath) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const outcome = await jellyfinProbe(
      basePath,
      controller.signal,
      getJellyfinHeaders(basePath),
    );
    return outcome.status === "ok";
  } finally {
    clearTimeout(timer);
  }
}

export function NetworkStatusProvider({ children }: { children: ReactNode }) {
  const [isConnected, setIsConnected] = useState(true);
  const [serverConnected, setServerConnected] = useState<boolean | null>(true);
  const [loading, setLoading] = useState(false);
  const [api] = useAtom(apiAtom);
  const [customHeadersVersion] = useAtom(customHeadersVersionAtom);
  const queryClient = useQueryClient();
  const wasServerConnected = useRef<boolean | null>(null);

  const appActive = useAppActive();
  const serverConnectedRef = useRef(serverConnected);
  serverConnectedRef.current = serverConnected;
  // Moves on when the device goes offline or the server changes: a check still
  // out then says nothing about now.
  const epochRef = useRef(0);
  const lastCheckRef = useRef(0);

  const basePath = api?.basePath;
  const validateConnection = useCallback(async () => {
    if (!basePath) return false;
    const epoch = epochRef.current;
    const check = ++lastCheckRef.current;
    // Any answer proves the server is there; only the newest check may say it is not.
    const outdated = () =>
      epoch !== epochRef.current || check !== lastCheckRef.current;

    let reachable = await checkApiReachable(basePath);
    if (!reachable && serverConnectedRef.current && !outdated()) {
      await new Promise((resolve) =>
        setTimeout(resolve, SERVER_CHECK_CONFIRM_MS),
      );
      if (outdated()) return false;
      reachable = await checkApiReachable(basePath);
    }
    if (reachable ? epoch === epochRef.current : !outdated()) {
      setServerConnected(reachable);
    }
    return reachable;
    // customHeadersVersion: re-probe with the headers the user just saved.
  }, [basePath, customHeadersVersion]);

  const retryCheck = useCallback(async () => {
    setLoading(true);
    await validateConnection();
    setLoading(false);
  }, [validateConnection]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(async (state) => {
      setIsConnected(!!state.isConnected);
      if (state.isConnected) {
        await validateConnection();
      } else {
        epochRef.current++;
        setServerConnected(false);
      }
    });

    return () => {
      epochRef.current++;
      unsubscribe();
    };
  }, [validateConnection]);

  // NetInfo reports only the device's own connection, so a server that comes
  // back, or a check lost on a weak one, would leave the app offline until a retry.
  const recheck = isConnected && serverConnected === false && appActive;
  useEffect(() => {
    if (!recheck) return;
    let stopped = false;
    let wait = SERVER_RECHECK_MIN_MS;
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      timer = setTimeout(async () => {
        await validateConnection();
        if (stopped) return;
        wait = Math.min(wait * 2, SERVER_RECHECK_MAX_MS);
        schedule();
      }, wait);
    };
    schedule();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [recheck, validateConnection]);

  useEffect(
    () =>
      onAppForeground(() => {
        if (serverConnectedRef.current === false) void validateConnection();
      }),
    [validateConnection],
  );

  useEffect(() => {
    if (serverConnected && wasServerConnected.current === false) {
      queryClient.refetchQueries({ type: "active" });
    }
    wasServerConnected.current = serverConnected;
  }, [serverConnected, queryClient]);

  const value = useMemo(
    () => ({ isConnected, serverConnected, loading, retryCheck }),
    [isConnected, serverConnected, loading, retryCheck],
  );

  return (
    <NetworkStatusContext.Provider value={value}>
      {children}
    </NetworkStatusContext.Provider>
  );
}

export function useNetworkStatus(): NetworkStatusContextType {
  const context = useContext(NetworkStatusContext);
  if (!context) {
    throw new Error(
      "useNetworkStatus must be used within NetworkStatusProvider",
    );
  }
  return context;
}
