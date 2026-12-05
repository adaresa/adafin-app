import { useAtomValue } from "jotai";
import { useMemo } from "react";
import {
  customHeadersVersionAtom,
  getIntegrationHeaders,
  type IntegrationKey,
} from "@/utils/customHeaders";

/**
 * An integration's custom proxy auth headers. `resolveOptions` feeds
 * `useServerUrlResolver`: behind a gateway the URL never validates without them.
 */
export function useIntegrationHeaders(integrationKey: IntegrationKey): {
  headers: Record<string, string>;
  resolveOptions: { headers: Record<string, string> };
} {
  const customHeadersVersion = useAtomValue(customHeadersVersionAtom);

  return useMemo(() => {
    const headers = getIntegrationHeaders(integrationKey);
    return { headers, resolveOptions: { headers } };
  }, [integrationKey, customHeadersVersion]);
}
