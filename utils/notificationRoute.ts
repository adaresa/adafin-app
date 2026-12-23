/**
 * The plugin sends an item's id and type (a batch of episodes: series and
 * season; manhwa chapters: the series), not a route. Anything else opens the app where it was.
 */
export const notificationRoute = (
  data: Record<string, unknown> | undefined | null,
): string | null => {
  if (!data) return null;

  // A notification posted by hand can carry its own route.
  if (typeof data.url === "string" && data.url.length > 0) return data.url;

  // Read rather than coerced: String({ toString: null }) throws, and nothing catches it here.
  const type = typeof data.type === "string" ? data.type.toLowerCase() : "";
  const itemId = typeof data.id === "string" ? data.id : undefined;
  const seriesId =
    typeof data.seriesId === "string" ? data.seriesId : undefined;
  const seasonIndex =
    typeof data.seasonIndex === "string" || typeof data.seasonIndex === "number"
      ? data.seasonIndex
      : undefined;

  if (type === "movie" && itemId)
    return `/(auth)/(tabs)/(home)/items/page?id=${itemId}`;

  if (type === "chapter" && seriesId)
    return `/(auth)/(tabs)/(manhwa)/manhwa/series/${encodeURIComponent(seriesId)}`;

  if (type !== "episode") return null;

  if (itemId) return `/(auth)/(tabs)/(home)/items/page?id=${itemId}`;

  if (!seriesId) return null;

  return seasonIndex === undefined || seasonIndex === ""
    ? `/(auth)/(tabs)/(home)/series/${seriesId}`
    : `/(auth)/(tabs)/(home)/series/${seriesId}?seasonIndex=${seasonIndex}`;
};

type NotificationAnswer = {
  actionIdentifier: string;
  notification?: {
    request: { content: { data?: Record<string, unknown> | null } };
  } | null;
};

// The plain tap's identifier comes from expo-notifications, which TV builds leave out.
export const isPlainTap = (
  answer: NotificationAnswer | null | undefined,
  plainTap: string,
): boolean => answer?.actionIdentifier === plainTap;

export const responseRoute = (
  answer: NotificationAnswer | null | undefined,
  plainTap: string,
): string | null =>
  answer?.notification && isPlainTap(answer, plainTap)
    ? notificationRoute(answer.notification.request.content.data)
    : null;
