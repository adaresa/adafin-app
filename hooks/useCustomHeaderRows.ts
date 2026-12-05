import { useCallback, useRef } from "react";
import type { CustomHeader } from "@/utils/customHeaders";

const createRowId = () =>
  `header-${Date.now()}-${Math.random().toString(36).slice(2)}`;

interface UseCustomHeaderRowsProps {
  headers: CustomHeader[];
  /** Every keystroke, without persisting. */
  onChange: (headers: CustomHeader[]) => void;
  /** Structural edits, and a blur after an actual edit. */
  onCommit?: (headers: CustomHeader[]) => void;
}

/**
 * Row bookkeeping for the header editors (phone CustomHeaderList and
 * TVCustomHeaderEditor): stable keys, edits, and when a change persists.
 */
export function useCustomHeaderRows({
  headers,
  onChange,
  onCommit,
}: UseCustomHeaderRowsProps) {
  // Rows are identified by position, which shifts: stable ids for React keys.
  const rowIdsRef = useRef<string[]>([]);
  while (rowIdsRef.current.length < headers.length) {
    rowIdsRef.current.push(createRowId());
  }
  if (rowIdsRef.current.length > headers.length) {
    rowIdsRef.current = rowIdsRef.current.slice(0, headers.length);
  }

  // A commit writes the Keychain and invalidates every cached header, so a
  // blur without an edit (tabbing through) must not trigger one.
  const dirtyRef = useRef(false);

  const commit = useCallback(
    (next: CustomHeader[]) => {
      dirtyRef.current = false;
      onCommit?.(next);
    },
    [onCommit],
  );

  const updateRow = useCallback(
    (index: number, updates: Partial<CustomHeader>, commitNow = false) => {
      const next = headers.map((header, i) =>
        i === index ? { ...header, ...updates } : header,
      );
      onChange(next);
      if (commitNow) commit(next);
      else dirtyRef.current = true;
    },
    [headers, onChange, commit],
  );

  const replaceRows = useCallback(
    (next: CustomHeader[]) => {
      rowIdsRef.current = next.map(
        (_, index) => rowIdsRef.current[index] ?? createRowId(),
      );
      onChange(next);
      commit(next);
    },
    [onChange, commit],
  );

  /** Removes one row, or the whole group a preset's rows form. */
  const removeRows = useCallback(
    (indices: number[]) => {
      const dropped = new Set(indices);
      rowIdsRef.current = rowIdsRef.current.filter((_, i) => !dropped.has(i));
      const next = headers.filter((_, i) => !dropped.has(i));
      onChange(next);
      commit(next);
    },
    [headers, onChange, commit],
  );

  const removeRow = useCallback(
    (index: number) => removeRows([index]),
    [removeRows],
  );

  /** Same change to every row of a group (enable/disable). */
  const updateRows = useCallback(
    (indices: number[], updates: Partial<CustomHeader>, commitNow = false) => {
      const touched = new Set(indices);
      const next = headers.map((header, i) =>
        touched.has(i) ? { ...header, ...updates } : header,
      );
      onChange(next);
      if (commitNow) commit(next);
      else dirtyRef.current = true;
    },
    [headers, onChange, commit],
  );

  const appendRows = useCallback(
    (added: CustomHeader[]) => {
      rowIdsRef.current.push(...added.map(() => createRowId()));
      const next = [...headers, ...added];
      onChange(next);
      commit(next);
    },
    [headers, onChange, commit],
  );

  const commitIfEdited = useCallback(() => {
    if (dirtyRef.current) commit(headers);
  }, [headers, commit]);

  return {
    rowIds: rowIdsRef.current,
    updateRow,
    updateRows,
    removeRow,
    removeRows,
    appendRows,
    replaceRows,
    commitIfEdited,
  };
}
