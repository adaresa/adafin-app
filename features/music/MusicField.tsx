import { BottomSheetTextInput } from "@gorhom/bottom-sheet";
import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { tide } from "@/design/colors";
import { hairline, layout, radii, sizes } from "@/design/space";
import { type } from "@/design/type";

/** A text field in one of music's sheets; its placeholder is its label. */
export function MusicField(props: ComponentProps<typeof BottomSheetTextInput>) {
  return (
    <BottomSheetTextInput
      accessibilityLabel={props.placeholder}
      placeholderTextColor={tide.text3}
      selectionColor={tide.accentText}
      cursorColor={tide.accentText}
      returnKeyType='done'
      style={styles.field}
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  field: {
    ...type.body,
    // A line height moves iOS's text off the field's middle.
    lineHeight: undefined,
    minHeight: sizes.buttonHeight,
    marginHorizontal: layout.screenMargin,
    paddingHorizontal: 16,
    color: tide.text,
    backgroundColor: tide.surface2,
    borderRadius: radii.group,
    borderWidth: hairline.width,
    borderColor: hairline.color,
  },
});
