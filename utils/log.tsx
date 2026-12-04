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
function useLogProvider() {
  const [watchers, setWatchers] = useState(0);
  // Polls only while watched, with gcTime 0: each fetch makes the persister
  // rewrite the whole cache.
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

export const writeToLog = (level: LogLevel, message: string, data?: any) => {
  storeLogEntry(level, message, reduceErrorsForLog(data));
};

// The log is exportable: a raw AxiosError serializes its auth headers, and a
// plain Error stringifies to "{}", so errors are reduced before storing.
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

// A spread copy of an AxiosError still carries isAxiosError and its config.
const isErrorForLog = (value: unknown): boolean =>
  isAxiosError(value) || value instanceof Error;

// Read through its own toJSON, as storage's JSON.stringify would.
const serializedForLog = (value: unknown): unknown =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { toJSON?: unknown }).toJSON === "function"
    ? (value as { toJSON: (key: string) => unknown }).toJSON("")
    : value;

// Errors one level down ({ itemId, error }, or a list) are reduced too; only a
// plain object or array holding one is rebuilt.
const reduceErrorsForLog = (data: unknown): unknown => {
  // A getter can throw; the unreduced value is no fallback, it keeps the secrets.
  try {
    if (isErrorForLog(data)) return describeErrorForLog(data);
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
