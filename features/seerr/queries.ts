// "seerr" first, or after what it is for, as ["search", "seerr", …].
export const isSeerrQuery = (queryKey: readonly unknown[]): boolean =>
  queryKey.includes("seerr");

// What a request, an approval or a decline changes whatever the title.
const TOUCHED_KINDS = [
  "recent_requests",
  "requests",
  "quota",
  "discover",
  "genre",
  "company",
  "person",
];

export const touchedByRequest =
  (title?: { mediaType: string; mediaId: number }) =>
  (queryKey: readonly unknown[]): boolean => {
    const [scope, kind, mediaType, id] = queryKey;
    if (scope === "search" || scope === "coming-up") return kind === "seerr";
    if (scope !== "seerr") return false;
    if (TOUCHED_KINDS.includes(kind as string)) return true;
    return (
      kind === "detail" &&
      title !== undefined &&
      mediaType === title.mediaType &&
      id === title.mediaId
    );
  };
