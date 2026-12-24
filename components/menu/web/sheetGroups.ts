import type { AppActionSheetOptions } from "@/hooks/useActionSheet";

const includes = (indexes: number | number[] | undefined, index: number) =>
  Array.isArray(indexes) ? indexes.includes(index) : indexes === index;

/** An action sheet's rows, what deletes in a group of its own, without its Cancel. */
export const sheetGroups = (sheet: AppActionSheetOptions) => {
  const rows = sheet.options
    .map((label, index) => ({
      label,
      index,
      checked:
        sheet.checkedButtonIndex === undefined
          ? undefined
          : index === sheet.checkedButtonIndex,
      destructive: includes(sheet.destructiveButtonIndex, index),
      disabled: sheet.disabledButtonIndices?.includes(index),
    }))
    .filter(({ index }) => index !== sheet.cancelButtonIndex);
  return {
    groups: [
      rows.filter(({ destructive }) => !destructive),
      rows.filter(({ destructive }) => destructive),
    ].filter((group) => group.length > 0),
    /** One with a message, or whose one answer deletes something, is asked in a dialog. */
    isQuestion:
      Boolean(sheet.message) || (rows.length === 1 && rows[0].destructive),
  };
};
