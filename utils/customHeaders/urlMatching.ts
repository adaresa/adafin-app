function withHttpProtocol(url: string): string {
  return /^https?:\/\//i.test(url) ? url : `https://${url}`;
}

export function normalizeHttpBaseUrl(url: string): string {
  return withHttpProtocol(url).replace(/\/+$/, "");
}

// Same origin and below the base path (a proxy may host Jellyfin under /jellyfin).
export function isUrlForBaseUrl(url: string, baseUrl: string): boolean {
  if (!url || !baseUrl.trim()) return false;

  const normalizedBase = normalizeHttpBaseUrl(baseUrl);

  // Fast path for every image: the base URL plus a path needs no parsing.
  // Anything else (explicit port, case, dot segments) takes the full compare.
  if (
    url.length > normalizedBase.length &&
    url.startsWith(`${normalizedBase}/`) &&
    !url.includes("..")
  ) {
    return true;
  }

  try {
    const parsedUrl = new URL(url);
    const parsedBase = new URL(normalizedBase);
    const basePath = parsedBase.pathname.replace(/\/$/, "");

    return (
      parsedUrl.origin === parsedBase.origin &&
      (basePath === "" ||
        parsedUrl.pathname === basePath ||
        parsedUrl.pathname.startsWith(`${basePath}/`))
    );
  } catch {
    return false;
  }
}
