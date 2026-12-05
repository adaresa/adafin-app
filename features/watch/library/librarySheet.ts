import type { TVLibrarySheetOption } from "@/utils/atoms/tvLibrarySheet";

export type TVLibrarySheetPlacement = "bottom" | "right";

// Android TV's own panels slide in from the right.
export const tvLibrarySheetPlacement = (os: string): TVLibrarySheetPlacement =>
  os === "android" ? "right" : "bottom";

export const ALL_OPTION = "__all__";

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

export const toggled = (selected: string[], value: string): string[] =>
  value === ALL_OPTION
    ? []
    : selected.includes(value)
      ? selected.filter((picked) => picked !== value)
      : [...selected, value];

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
