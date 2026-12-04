// The host is matched on its own so `https://emby` keeps its name, and only
// the last segment goes, so a base path such as `/jellyfin` stays.
const LEGACY_ROUTE_PREFIX_RE =
  /^((?:https?:\/\/)?(?:[^/?#@\s]*@)?(?:\[[^\]]*\]|[^/?#:@\s]+)(?::\d+)?(?:\/[^?#]*?[^/?#])?)\/+(?:emby|mediabrowser)\/*$/i;

/** Jellyfin 12 dropped the `/emby` and `/mediabrowser` aliases (jellyfin/jellyfin#15669) and answers only at the root. */
export function stripLegacyRoutePrefix(url: string): string {
  return url.replace(LEGACY_ROUTE_PREFIX_RE, "$1");
}
