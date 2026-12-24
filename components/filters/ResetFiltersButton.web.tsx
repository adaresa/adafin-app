import { useFilterReset } from "@/hooks/useFilterReset";
import { ResetButton } from "./web/Pick";

/** For filters only: a collection opens in an order of its own, which is no choice to take back. */
export function ResetFiltersButton({ libraryId }: { libraryId: string }) {
  const { hasFilters, resetAllFilters } = useFilterReset(libraryId);
  return hasFilters ? <ResetButton onPress={resetAllFilters} /> : null;
}
