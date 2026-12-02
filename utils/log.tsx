import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useFocusEffect } from "expo-router";
import type React from "react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
} from "react";
import { UNRENDERABLE_LOG_VALUE } from "@/constants/Logs";
import { isPlainObject } from "./errors";
import { type LogLevel, readFromLog, storeLogEntry } from "./logStorage";

export type { LogLevel };
export { readFromLog };

const LogContext = createContext<ReturnType<typeof useLogProvider> | null>(
  null,
);
const _DownloadContext = createContext<ReturnType<
  typeof useLogProvider
> | null>(null);

function useLogProvider() {
  const [watchers, setWatchers] = useState(0);
  // gcTime 0 keeps the query out of the persisted cache, and it polls only
  // while the logs page reads it: every fetch emits a cache event, and the
  // persister rewrites the whole cache on each one.
  const { data: logs } = useQuery({
    queryKey: ["logs"],
    queryFn: async () => readFromLog(),
    refetchInterval: 1000,
    gcTime: 0,
    enabled: watchers > 0,
  });

  // Stable, so a consumer's effect does not re-register on every new log.
  const watch = useCallback(() => {
    setWatchers((count) => count + 1);
    return () => setWatchers((count) => count - 1);
  }, []);

  return useMemo(() => ({ logs, watch }), [logs, watch]);
}

// Callers pass what they caught: an error is reduced before it is stored,
// whoever logs it.
export const writeToLog = (level: LogLevel, message: string, data?: any) => {
  storeLogEntry(level, message, reduceErrorsForLog(data));
};

// The local log is exportable (Settings → Logs shares it as logs.txt), so a
// caught error is reduced to a curated shape before it is persisted: a raw
// AxiosError serializes its request config INCLUDING the Authorization and
// X-Api-Key headers, and a plain Error stringifies to "{}" (message/stack
// are non-enumerable) — both wrong, in opposite directions.
const describeErrorForLog = (error: unknown): unknown => {
  if (isAxiosError(error)) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      // AxiosError.from keeps the original status when no response came.
      status: error.response?.status ?? error.status,
      url: error.config?.url?.split("?")[0],
    };
  }
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack?.split("\n").slice(0, 8).join("\n"),
    };
  }
  return error;
};

// A spread copy of an AxiosError is a plain object that still carries
// isAxiosError and its config, so it counts as the request it is.
const isErrorForLog = (value: unknown): boolean =>
  isAxiosError(value) || value instanceof Error;

// A value that serializes itself is read the way storage's JSON.stringify
// reads it, through its own toJSON: what that leaves out stays out.
const serializedForLog = (value: unknown): unknown =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { toJSON?: unknown }).toJSON === "function"
    ? (value as { toJSON: (key: string) => unknown }).toJSON("")
    : value;

// A caller can wrap what it caught ({ itemId, error }) or list several, so
// the values one level down are reduced too. Only a plain object or an array
// that holds an error is rebuilt: anything else keeps the JSON it already had.
const reduceErrorsForLog = (data: unknown): unknown => {
  // Reading a value can throw (a getter) and the logger must not. The value
  // unreduced is no fallback: it would keep what reduction is there to drop.
  try {
    if (isErrorForLog(data)) return describeErrorForLog(data);
    // An error the wrapper's toJSON hands back is reduced like any other.
    const value = serializedForLog(data);
    if (isErrorForLog(value)) return describeErrorForLog(value);
    if (!Array.isArray(value) && !isPlainObject(value)) return value;
    if (!Object.values(value).some(isErrorForLog)) return value;
    if (Array.isArray(value)) return value.map(describeErrorForLog);
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        describeErrorForLog(entry),
      ]),
    );
  } catch {
    return UNRENDERABLE_LOG_VALUE;
  }
};

export const writeInfoLog = (message: string, data?: any) =>
  writeToLog("INFO", message, data);
export const writeErrorLog = (message: string, data?: any) =>
  writeToLog("ERROR", message, data);
export const writeDebugLog = (message: string, data?: any) => {
  if (process.env.EXPO_PUBLIC_WRITE_DEBUG === "1") {
    writeToLog("DEBUG", message, data);
  }
};

export function useLog() {
  const context = useContext(LogContext);
  if (context === null) {
    throw new Error("useLog must be used within a LogProvider");
  }
  const { watch } = context;
  useFocusEffect(useCallback(() => watch(), [watch]));
  return { logs: context.logs };
}

export function LogProvider({ children }: { children: React.ReactNode }) {
  const provider = useLogProvider();

  return <LogContext.Provider value={provider}>{children}</LogContext.Provider>;
}
