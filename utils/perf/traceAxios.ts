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
 * Times every request of an axios instance for the performance trace. Does
 * nothing in a build without the trace, so production carries no hook.
 * Install it last: axios runs request interceptors in reverse order, so the
 * last one installed starts its clock before the others do their work, and
 * the clock covers the whole request as the app waits for it.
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
