import type { TVLibrarySheetOption } from "@/utils/atoms/tvLibrarySheet";

/** Where a TV library sheet stands on screen. */
export type TVLibrarySheetPlacement = "bottom" | "right";

/**
 * A sheet rises from the bottom on Apple TV and slides in from the right on
 * Android TV, where the platform's own panels do.
 */
export const tvLibrarySheetPlacement = (os: string): TVLibrarySheetPlacement =>
  os === "android" ? "right" : "bottom";

/** The option that stands for "nothing picked" in a filter's list. */
export const ALL_OPTION = "__all__";

/**
 * What a filter is set to, in a few words: nothing, the one pick by name, or
 * how many.
 */
export const filterSummary = (
  options: TVLibrarySheetOption[],
  labels: { all: string; count: (count: number) => string },
): string => {
  const picked = options.filter(
    (option) => option.selected && option.value !== ALL_OPTION,
  );
  if (picked.length === 0) return labels.all;
  if (picked.length === 1) return picked[0].label;
  return labels.count(picked.length);
};

/** A filter's picks after one more press: "all" clears, a pick toggles. */
export const toggled = (selected: string[], value: string): string[] =>
  value === ALL_OPTION
    ? []
    : selected.includes(value)
      ? selected.filter((picked) => picked !== value)
      : [...selected, value];

/** A filter's choices, "All" first, each marked when picked. */
export const optionsWithAll = (
  allLabel: string,
  values: readonly (string | number)[] | undefined,
  selected: string[],
): TVLibrarySheetOption[] => [
  { label: allLabel, value: ALL_OPTION, selected: selected.length === 0 },
  ...(values || []).map((value) => ({
    label: String(value),
    value: String(value),
    selected: selected.includes(String(value)),
  })),
];
