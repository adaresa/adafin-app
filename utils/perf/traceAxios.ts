import type { AxiosInstance, InternalAxiosRequestConfig } from "axios";
import { PERF_TRACE_ENABLED } from "@/constants/PerfTrace";
import { perfRequest, type RequestKind } from "./trace";

type Done = (status?: string | number) => void;
type TracedConfig = InternalAxiosRequestConfig & { perfDone?: Done };

const fullUrl = (config: InternalAxiosRequestConfig): string => {
  const url = config.url ?? "";
  return config.baseURL && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)
    ? `${config.baseURL.replace(/\/$/, "")}/${url.replace(/^\//, "")}`
    : url;
};

/**
 * Install it last: axios runs request interceptors in reverse order, so its
 * clock starts before the others do their work.
 */
export const traceAxios = (instance: AxiosInstance, kind: RequestKind) => {
  if (!PERF_TRACE_ENABLED) return;
  instance.interceptors.request.use((config: TracedConfig) => {
    config.perfDone = perfRequest(kind, fullUrl(config));
    return config;
  });
  instance.interceptors.response.use(
    (response) => {
      (response.config as TracedConfig).perfDone?.(response.status);
      return response;
    },
    (error) => {
      const config = error?.config as TracedConfig | undefined;
      config?.perfDone?.(error?.response?.status ?? error?.code ?? "error");
      return Promise.reject(error);
    },
  );
};
