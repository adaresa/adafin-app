import { useEffect } from "react";
import { Platform, StyleSheet } from "react-native";
import { SheetScrollView } from "@/components/common/SheetContent";
import { MenuDivider, MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
import { TideText } from "@/design/components/TideText";
import { space } from "@/design/space";
import {
  type AppActionSheetOptions,
  setActionSheetPresenter,
} from "@/hooks/useActionSheet";
import { useGlobalModal } from "@/providers/GlobalModalProvider";

const includes = (indexes: number | number[] | undefined, index: number) =>
  Array.isArray(indexes) ? indexes.includes(index) : indexes === index;

/** The action sheet as a menu sheet. */
export function ActionSheetMenu({
  sheet,
  onSelect,
}: {
  sheet: AppActionSheetOptions;
  onSelect: (index: number) => void;
}) {
  const { title, message, options, cancelButtonIndex } = sheet;
  const rows = options
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => index !== cancelButtonIndex);
  // A list closes with a swipe, back or a tap outside. A question keeps its
  // Cancel: one with a message, or whose one answer deletes something.
  const isQuestion =
    Boolean(message) ||
    (rows.length === 1 &&
      includes(sheet.destructiveButtonIndex, rows[0].index));
  const cancel =
    isQuestion && cancelButtonIndex !== undefined
      ? options[cancelButtonIndex]
      : undefined;

  return (
    <SheetScrollView>
      {title ? <MenuTitle>{title}</MenuTitle> : null}
      {message ? (
        <TideText variant='bodySmall' color='text2' style={styles.message}>
          {message}
        </TideText>
      ) : null}
      {rows.map(({ label, index }) => (
        <MenuRow
          key={index}
          label={label}
          selected={
            sheet.checkedButtonIndex === undefined
              ? undefined
              : index === sheet.checkedButtonIndex
          }
          destructive={includes(sheet.destructiveButtonIndex, index)}
          disabled={sheet.disabledButtonIndices?.includes(index)}
          onPress={() => onSelect(index)}
        />
      ))}
      {cancel !== undefined && cancelButtonIndex !== undefined ? (
        <>
          <MenuDivider />
          <MenuRow label={cancel} onPress={() => onSelect(cancelButtonIndex)} />
        </>
      ) : null}
    </SheetScrollView>
  );
}

/**
 * Has Android draw `useActionSheet`'s sheets in the global modal, like every
 * other menu. Rendered once, beside it; the iPhone keeps the system's sheet.
 */
export function ActionSheetHost() {
  const { showModal, hideModal, afterModalClosed } = useGlobalModal();

  useEffect(() => {
    if (Platform.OS !== "android") return;
    setActionSheetPresenter((sheet, callback) => {
      let answer: number | undefined;
      showModal(
        <ActionSheetMenu
          sheet={sheet}
          onSelect={(index) => {
            // The rows can be tapped until the sheet is gone; the first counts.
            if (answer !== undefined) return;
            answer = index;
            hideModal();
          }}
        />,
      );
      // Once it is gone: an answer may open the next sheet.
      afterModalClosed(() => callback(answer ?? sheet.cancelButtonIndex));
    });
    return () => setActionSheetPresenter(null);
  }, [showModal, hideModal, afterModalClosed]);

  return null;
}

const styles = StyleSheet.create({
  message: { paddingHorizontal: space.xs, paddingBottom: space.s },
});
