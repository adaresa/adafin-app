/** "Home server · jellyfin.example.com", or just the host. */
export const serverLine = (basePath?: string, name?: string) => {
  if (!basePath) return name ?? "";
  let host = basePath;
  try {
    host = new URL(basePath).host || basePath;
  } catch {
    // Not a URL: shown as it is.
  }
  return name && name !== host && name !== basePath
    ? `${name} · ${host}`
    : host;
};
