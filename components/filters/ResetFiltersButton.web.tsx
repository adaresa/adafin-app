import { useFilterReset } from "@/hooks/useFilterReset";
import { ResetButton } from "./web/Pick";

export function ResetFiltersButton({ libraryId }: { libraryId: string }) {
  const { hasActiveFilters, resetAllFilters } = useFilterReset(libraryId);
  return hasActiveFilters ? <ResetButton onPress={resetAllFilters} /> : null;
}
