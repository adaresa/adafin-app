import type { Api } from "@jellyfin/sdk";
import { getSessionApi } from "@jellyfin/sdk/lib/utils/api";
import { isAxiosError } from "axios";
import { useAtomValue } from "jotai";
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
import { useTranslation } from "react-i18next";
import { AppState, type AppStateStatus, Platform } from "react-native";
import {
  ADAFIN_APP_STORE_URL,
  ADAFIN_CLIENT_ICON_URL,
} from "@/constants/Identity";
import { useNetworkAwareQueryClient } from "@/hooks/useNetworkAwareQueryClient";
import { canStepSystemVolume } from "@/modules/system-volume";
import { apiAtom } from "@/providers/JellyfinProvider";
import { useNetworkStatus } from "@/providers/NetworkStatusProvider";
import { getJellyfinHeaders, hasHeaders } from "@/utils/customHeaders";
import { getOrSetDeviceId } from "@/utils/device";
import { describeHttpResponse } from "@/utils/errors";
import {
  getAcceptLanguage,
  withAcceptLanguage,
} from "@/utils/jellyfin/acceptLanguage";
import { getWebSocketUrl } from "@/utils/jellyfin/getWebSocketUrl";
import { supportedCommands } from "@/utils/jellyfin/playbackModes";
import {
  createSocketFailureRecorder,
  reportSocketFastRetriesExhausted,
} from "@/utils/jellyfin/socketFailure";
import { SocketLifecycle } from "@/utils/jellyfin/socketLifecycle";
import { writeErrorLog } from "@/utils/log";

// Refreshed when the server reports that the library changed.
const LIBRARY_CHANGE_QUERY_KEYS = [
  ["home"],
  ["library-items"],
  ["nextUp-all"],
  ["nextUp"],
  ["resumeItems"],
  ["seasons"],
  ["episodes"],
  ["AllEpisodes"],
] as const;

// Refreshed on `UserDataChanged`: only the progression-based sections, so finishing an episode
// does not refetch "recently added".
const USER_DATA_CHANGE_QUERY_KEYS = [
  ["home", "continueAndNextUp"],
  ["home", "resumeItems"],
  ["home", "nextUp-all"],
  ["home", "heroItems"],
  ["resumeItems"],
  ["nextUp-all"],
  ["nextUp"],
] as const;

interface WebSocketMessage {
  MessageType: string;
  Data: any;
}

interface WebSocketProviderProps {
  children: ReactNode;
}

type WebSocketMessageHandler = (data: any, message: WebSocketMessage) => void;

interface WebSocketContextType {
  isConnected: boolean;
  /** Calls the handler for every matching message. Returns the unsubscribe. */
  subscribe: (
    messageType: string,
    handler: WebSocketMessageHandler,
  ) => () => void;
  sendMessage: (message: any) => void;
  /** Native playback owns whether backgrounding leaves its SyncPlay group. */
  retainInBackground: () => () => void;
}

const WebSocketContext = createContext<WebSocketContextType | null>(null);

type RNWebSocketConstructor = new (
  url: string,
  protocols: string[] | string | undefined,
  options: { headers: Record<string, string> },
) => WebSocket;

const FIRST_CAPABILITIES_RETRY_MS = 3000;
const SLOWEST_CAPABILITIES_RETRY_MS = 60000;

/**
 * Tells the server what this device takes from a remote, and tries again until it has heard:
 * a Jellyfin that is still starting accepts the socket but answers this with 503.
 */
const postCapabilities = async (api: Api, isStillOpen: () => boolean) => {
  let retryDelay = FIRST_CAPABILITIES_RETRY_MS;
  let logged = false;
  while (isStillOpen()) {
    try {
      await getSessionApi(api).postFullCapabilities({
        clientCapabilitiesDto: {
          AppStoreUrl: ADAFIN_APP_STORE_URL,
          IconUrl: ADAFIN_CLIENT_ICON_URL,
          PlayableMediaTypes: ["Audio", "Video"],
          SupportedCommands: supportedCommands(
            Platform.isTV,
            // A phone in the hand has its own volume buttons.
            Platform.isTV && canStepSystemVolume(),
          ),
          SupportsMediaControl: true,
          SupportsPersistentIdentifier: true,
        },
      });
      return;
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      // Routine session expiry.
      if (status === 401) return;
      // Connectivity failures are filtered centrally. A rejection left silently breaks remote
      // control; the response's content type and Server header tell Jellyfin's refusal from a
      // proxy's (405 after an http→https redirect). Once per socket, not per try.
      if (!logged) {
        logged = true;
        // Jellyfin answers 404 when this POST races session registration, and 503 while it
        // starts. Local log only.
        writeErrorLog(
          "Posting session capabilities failed",
          status === 404 || status === 503
            ? describeHttpResponse(error)
            : error,
        );
      }
    }
    const delay = retryDelay;
    await new Promise((resolve) => setTimeout(resolve, delay));
    retryDelay = Math.min(retryDelay * 2, SLOWEST_CAPABILITIES_RETRY_MS);
  }
};

export const WebSocketProvider = ({ children }: WebSocketProviderProps) => {
  const api = useAtomValue(apiAtom);
  const { isConnected: isNetworkConnected, serverConnected } =
    useNetworkStatus();
  // Report a failed fast retry window once; recovery keeps retrying slowly.
  const reportedSocketRetryExhaustionRef = useRef(false);
  // The server localizes socket messages by the handshake's language, so a new language needs
  // a new socket; useTranslation re-renders this provider on a change.
  useTranslation();
  const acceptLanguage = getAcceptLanguage();
  const serverConnectedRef = useRef(serverConnected);
  serverConnectedRef.current = serverConnected;
  const previousServerConnectedRef = useRef(serverConnected);
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [socketLifecycle] = useState(
    () =>
      new SocketLifecycle(
        () => AppState.currentState,
        () => setIsConnected(false),
      ),
  );
  const queryClient = useNetworkAwareQueryClient();
  const deviceId = useMemo(() => {
    return getOrSetDeviceId();
  }, []);
  const reconnectAttemptsRef = useRef(0);
  const libraryChangeDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const userDataChangeDebounceRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  // messageType -> handlers, in a ref so dispatching never re-renders.
  const listenersRef = useRef<Map<string, Set<WebSocketMessageHandler>>>(
    new Map(),
  );

  const subscribe = useCallback(
    (messageType: string, handler: WebSocketMessageHandler) => {
      const listeners = listenersRef.current;
      let handlers = listeners.get(messageType);
      if (!handlers) {
        handlers = new Set();
        listeners.set(messageType, handlers);
      }
      handlers.add(handler);
      return () => {
        handlers?.delete(handler);
        // Only if the entry is still this set: a stale cleanup after a re-subscribe would
        // otherwise drop the new subscribers.
        if (
          handlers &&
          handlers.size === 0 &&
          listeners.get(messageType) === handlers
        ) {
          listeners.delete(messageType);
        }
      };
    },
    [],
  );

  const dispatchMessage = useCallback((message: WebSocketMessage) => {
    const handlers = listenersRef.current.get(message.MessageType);
    if (!handlers || handlers.size === 0) return;
    // Copy to tolerate handlers that unsubscribe during dispatch.
    for (const handler of [...handlers]) {
      // One throwing subscriber must not abort the rest, nor read as a parse failure.
      try {
        handler(message.Data, message);
      } catch (error) {
        writeErrorLog("WebSocket message handler threw", error);
      }
    }
  }, []);

  const connectWebSocket = useCallback(() => {
    // Never two live sockets: each would double the fan-out and the invalidations.
    socketLifecycle.cancelReconnect();

    if (
      !deviceId ||
      !api?.accessToken ||
      !isNetworkConnected ||
      !socketLifecycle.canConnect()
    ) {
      return;
    }

    const url = getWebSocketUrl(api.basePath, api.accessToken, deviceId);
    // Not an http(s) base path: no live updates rather than a throw that unmounts every
    // provider below the root. The address stays out of the message.
    if (!url) {
      writeErrorLog("WebSocket: server address is not an http(s) URL");
      return;
    }

    // RN's WebSocket takes headers as a third argument, so a gateway-protected server can
    // complete the handshake.
    const headers = withAcceptLanguage(
      getJellyfinHeaders(api.basePath),
      acceptLanguage,
    );
    // A browser takes no headers, and sends its own language.
    const newWebSocket =
      Platform.OS !== "web" && hasHeaders(headers)
        ? new (WebSocket as unknown as RNWebSocketConstructor)(url, undefined, {
            headers,
          })
        : new WebSocket(url);
    socketLifecycle.setSocket(newWebSocket);
    let keepAliveInterval: ReturnType<typeof setInterval> | null = null;

    const fastReconnectAttempts = 5;
    const fastReconnectDelay = 10000;
    const slowReconnectDelay = 60000;

    newWebSocket.onopen = () => {
      if (!socketLifecycle.isCurrent(newWebSocket)) return;
      setIsConnected(true);
      // Every time: Jellyfin keeps them in memory, so a restarted server has forgotten
      // them, and the phone's remote no longer finds a TV left open.
      void postCapabilities(
        api,
        () =>
          socketLifecycle.isCurrent(newWebSocket) &&
          newWebSocket.readyState === 1,
      );
      reconnectAttemptsRef.current = 0;
      socketLifecycle.cancelReconnect();
      keepAliveInterval = setInterval(() => {
        socketLifecycle.sendKeepAlive(newWebSocket);
      }, 30000);
    };

    const failure = createSocketFailureRecorder();

    const scheduleReconnect = () => {
      if (
        !socketLifecycle.isCurrent(newWebSocket) ||
        socketLifecycle.hasPendingReconnect()
      )
        return;
      const fastRetriesExhausted =
        reconnectAttemptsRef.current >= fastReconnectAttempts;
      if (
        fastRetriesExhausted &&
        serverConnectedRef.current === true &&
        !reportedSocketRetryExhaustionRef.current
      ) {
        // The close event after an error gives the reason. Proxy refusals stay out of reports.
        reportedSocketRetryExhaustionRef.current = true;
        setTimeout(() => {
          if (socketLifecycle.isCurrent(newWebSocket))
            reportSocketFastRetriesExhausted(failure.describe());
        }, 0);
      }
      if (
        socketLifecycle.scheduleReconnect(
          newWebSocket,
          fastRetriesExhausted ? slowReconnectDelay : fastReconnectDelay,
          connectWebSocket,
        )
      )
        reconnectAttemptsRef.current = Math.min(
          fastReconnectAttempts,
          reconnectAttemptsRef.current + 1,
        );
    };

    newWebSocket.onerror = (event) => {
      if (!socketLifecycle.isCurrent(newWebSocket)) return;
      // Not logged: expected offline.
      setIsConnected(false);
      failure.error(event);
      scheduleReconnect();
    };

    newWebSocket.onclose = (event) => {
      if (keepAliveInterval) {
        clearInterval(keepAliveInterval);
      }
      if (!socketLifecycle.isCurrent(newWebSocket)) return;
      setIsConnected(false);
      failure.close(event);
      scheduleReconnect();
    };
    newWebSocket.onmessage = (e) => {
      if (!socketLifecycle.isCurrent(newWebSocket)) return;
      try {
        const message = JSON.parse(e.data);
        // Native PiP or backgrounding can suspend JS timers, so answer here, not on the next
        // heartbeat.
        socketLifecycle.respondToKeepAlive(newWebSocket, message.MessageType);
        dispatchMessage(message);
      } catch (error) {
        writeErrorLog("Error parsing WebSocket message", error);
      }
    };
    setWs(newWebSocket);

    return () => {
      if (keepAliveInterval) {
        clearInterval(keepAliveInterval);
      }
      socketLifecycle.closeSocket(newWebSocket);
    };
  }, [
    api,
    deviceId,
    isNetworkConnected,
    dispatchMessage,
    socketLifecycle,
    acceptLanguage,
  ]);

  const handleLibraryChanged = useCallback(
    (data: any) => {
      // Only refresh when the item set actually changed.
      const hasChanges =
        (data?.ItemsAdded?.length ?? 0) > 0 ||
        (data?.ItemsRemoved?.length ?? 0) > 0 ||
        (data?.ItemsUpdated?.length ?? 0) > 0 ||
        (data?.FoldersAddedTo?.length ?? 0) > 0 ||
        (data?.FoldersRemovedFrom?.length ?? 0) > 0;

      if (!hasChanges) {
        return;
      }

      // One scan can send several, so debounce.
      if (libraryChangeDebounceRef.current) {
        clearTimeout(libraryChangeDebounceRef.current);
      }
      libraryChangeDebounceRef.current = setTimeout(() => {
        for (const queryKey of LIBRARY_CHANGE_QUERY_KEYS) {
          queryClient.invalidateQueries({ queryKey: [...queryKey] });
        }
      }, 1000);
    },
    [queryClient],
  );

  const handleUserDataChanged = useCallback(
    (data: any) => {
      if (!((data?.UserDataList?.length ?? 0) > 0)) {
        return;
      }

      // Finishing an item can send several, so debounce.
      if (userDataChangeDebounceRef.current) {
        clearTimeout(userDataChangeDebounceRef.current);
      }
      userDataChangeDebounceRef.current = setTimeout(() => {
        for (const queryKey of USER_DATA_CHANGE_QUERY_KEYS) {
          queryClient.invalidateQueries({ queryKey: [...queryKey] });
        }
      }, 800);
    },
    [queryClient],
  );

  useEffect(
    () => subscribe("LibraryChanged", handleLibraryChanged),
    [subscribe, handleLibraryChanged],
  );

  useEffect(
    () => subscribe("UserDataChanged", handleUserDataChanged),
    [subscribe, handleUserDataChanged],
  );

  useEffect(() => {
    return () => {
      if (libraryChangeDebounceRef.current) {
        clearTimeout(libraryChangeDebounceRef.current);
      }
      if (userDataChangeDebounceRef.current) {
        clearTimeout(userDataChangeDebounceRef.current);
      }
      socketLifecycle.cancelReconnect();
    };
  }, [socketLifecycle]);

  // The server's "Play" command is handled by NativePlayerProvider, below this one.

  useEffect(() => {
    const cleanup = connectWebSocket();
    return () => {
      cleanup?.();
      // Close the current socket, which a reconnect may have replaced, even with a lease.
      socketLifecycle.close();
      setIsConnected(false);
    };
  }, [connectWebSocket, socketLifecycle]);

  // Home's Retry proves the server is back: restart the fast retry window, keeping a healthy socket.
  useEffect(() => {
    const previous = previousServerConnectedRef.current;
    previousServerConnectedRef.current = serverConnected;
    if (
      previous === false &&
      serverConnected === true &&
      socketLifecycle.canConnect()
    ) {
      reconnectAttemptsRef.current = 0;
      connectWebSocket();
    }
  }, [serverConnected, connectWebSocket, socketLifecycle]);

  useEffect(() => {
    const handleAppStateChange = (state: AppStateStatus) => {
      if (socketLifecycle.onAppState(state)) connectWebSocket();
    };

    const subscription = AppState.addEventListener(
      "change",
      handleAppStateChange,
    );

    return () => {
      subscription.remove();
    };
  }, [socketLifecycle, connectWebSocket]);
  const sendMessage = useCallback(
    (message: any) => {
      if (ws && isConnected) {
        ws.send(JSON.stringify(message));
      }
      // Expected offline.
    },
    [ws, isConnected],
  );
  const value = useMemo(
    () => ({
      isConnected,
      subscribe,
      sendMessage,
      retainInBackground: socketLifecycle.retainInBackground,
    }),
    [isConnected, subscribe, sendMessage, socketLifecycle],
  );
  return (
    <WebSocketContext.Provider value={value}>
      {children}
    </WebSocketContext.Provider>
  );
};

export const useWebSocketContext = (): WebSocketContextType => {
  const context = useContext(WebSocketContext);
  if (!context) {
    throw new Error(
      "useWebSocketContext must be used within a WebSocketProvider",
    );
  }
  return context;
};
