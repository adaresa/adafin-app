import type { Api, Jellyfin } from "@jellyfin/sdk";
import axios, { type InternalAxiosRequestConfig } from "axios";
import { getJellyfinHeaders, isUrlForBaseUrl } from "@/utils/customHeaders";
import { traceAxios } from "@/utils/perf/traceAxios";
import { ACCEPT_LANGUAGE_HEADER, getAcceptLanguage } from "./acceptLanguage";

/** Protocol-relative URLs count: axios treats them as absolute too. */
const isAbsoluteUrl = (url: string): boolean =>
  /^([a-z][a-z0-9+.-]*:)?\/\//i.test(url);

const isForServer = (
  config: InternalAxiosRequestConfig,
  serverUrl: string,
): boolean => {
  const url = config.url ?? "";
  if (isAbsoluteUrl(url)) return isUrlForBaseUrl(url, serverUrl);

  // A relative url goes wherever the request's base points; with no base the
  // destination is unverifiable and gets no credentials.
  return !!config.baseURL && isUrlForBaseUrl(config.baseURL, serverUrl);
};

/**
 * A Jellyfin `Api` whose requests carry the server's custom proxy headers and
 * the app language. Installed here, not in a provider effect, because child
 * effects run first and a cold start's first queries would go out without
 * them. Both are read per request, so a settings edit applies at once.
 *
 * Its own axios instance: on the global one the interceptors caught every
 * bare `axios` call in the app. The headers are still guarded per request,
 * since `api.axiosInstance` is public and callers pass it foreign URLs.
 */
export function createApiWithCustomHeaders(
  jellyfin: Jellyfin,
  serverUrl: string,
  accessToken?: string,
): Api {
  const api = jellyfin.createApi(serverUrl, accessToken, axios.create());

  api.axiosInstance.interceptors.request.use((config) => {
    if (!isForServer(config, serverUrl)) return config;

    // Before the custom headers, so a hand-set one wins. Set here because
    // `augmentations/api.ts` replaces a request's headers with Authorization.
    const language = getAcceptLanguage();
    if (language) config.headers.set(ACCEPT_LANGUAGE_HEADER, language);

    for (const [key, value] of Object.entries(getJellyfinHeaders(serverUrl))) {
      config.headers.set(key, value);
    }
    return config;
  });
  traceAxios(api.axiosInstance, "jellyfin");

  return api;
}
