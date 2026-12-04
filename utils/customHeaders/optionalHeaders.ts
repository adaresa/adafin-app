// expo-image, expo-file-system and track-player behave differently once a
// `headers` key exists, so it is added only when there are headers.

export function hasHeaders(
  headers?: Record<string, string> | null,
): headers is Record<string, string> {
  return !!headers && Object.keys(headers).length > 0;
}

export function sourceWithOptionalHeaders(
  uri: string,
  headers?: Record<string, string> | null,
): { uri: string; headers?: Record<string, string> } {
  return hasHeaders(headers) ? { uri, headers } : { uri };
}

export function optionsWithOptionalHeaders<T extends object>(
  options: T,
  headers?: Record<string, string> | null,
): T & { headers?: Record<string, string> } {
  if (!hasHeaders(headers)) return options;

  const existingHeaders = (options as { headers?: Record<string, string> })
    .headers;

  return {
    ...options,
    headers: { ...(existingHeaders ?? {}), ...headers },
  };
}
