import type React from "react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Keyboard, StyleSheet, View } from "react-native";
import {
  SheetScrollView,
  useSheetContentPadding,
} from "@/components/common/SheetContent";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { sizes } from "@/design/space";
import {
  type CustomHeader,
  HEADER_PRESETS,
  type HeaderPreset,
  presetRows,
} from "@/utils/customHeaders";
import { CustomHeaderList } from "./CustomHeaderList";

interface CustomHeaderSheetProps {
  // GlobalModal snapshots content, so the sheet owns its rows.
  initialHeaders: CustomHeader[];
  // So a swipe-to-dismiss keeps the edits.
  onChange?: (headers: CustomHeader[]) => void;
  // Persists once, when the sheet goes away, so a saved server is not rewritten
  // (Keychain and every cached header) on each keystroke.
  onCommit?: (headers: CustomHeader[]) => void;
  onClose: () => void;
}

// Presets are a second view in the same sheet: GlobalModal holds one sheet at
// a time, and replacing its content would lose the typed rows.
export function CustomHeaderSheet({
  initialHeaders,
  onChange,
  onCommit,
  onClose,
}: CustomHeaderSheetProps): React.ReactElement {
  const { t } = useTranslation();
  const padding = useSheetContentPadding();

  const [headers, setHeaders] = useState<CustomHeader[]>(initialHeaders);
  const [showPresets, setShowPresets] = useState(false);

  // Edge to edge, Android never resizes the window for the keyboard, so the
  // content is padded by its height to scroll the lower fields into view.
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboardHeight(event.endCoordinates.height),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardHeight(0),
    );

    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  // Read on the way out, so the commit sees the last edit.
  const latestHeaders = useRef(initialHeaders);
  const commitRef = useRef(onCommit);
  commitRef.current = onCommit;

  useEffect(
    () => () => {
      commitRef.current?.(latestHeaders.current);
    },
    [],
  );

  const update = (next: CustomHeader[]) => {
    latestHeaders.current = next;
    setHeaders(next);
    onChange?.(next);
  };

  const applyPreset = (preset: HeaderPreset) => {
    update([...headers, ...presetRows(preset)]);
    setShowPresets(false);
  };

  return (
    <SheetScrollView
      contentContainerStyle={{
        paddingBottom: padding.paddingBottom + keyboardHeight,
        gap: 12,
      }}
    >
      {showPresets ? (
        <>
          <View style={styles.back}>
            <PressableScale
              onPress={() => setShowPresets(false)}
              scale={PRESS_SCALE_SMALL}
              style={styles.backTarget}
              accessibilityRole='button'
              accessibilityLabel={t("common.back")}
            >
              <TideIcon name='back' size={18} />
            </PressableScale>
            <TideText variant='sectionTitle' accessibilityRole='header'>
              {t("custom_headers.presets_title")}
            </TideText>
          </View>

          <ListGroup>
            {HEADER_PRESETS.map((preset) => (
              <ListItem
                key={preset.id}
                title={preset.label}
                subtitle={preset.description}
                onPress={() => applyPreset(preset)}
              >
                <TideIcon name='add' size={18} color={tide.accentText} />
              </ListItem>
            ))}
          </ListGroup>
        </>
      ) : (
        <>
          <TideText variant='sectionTitle' accessibilityRole='header'>
            {t("custom_headers.title")}
          </TideText>
          <TideText variant='bodySmall' color='text2'>
            {t("custom_headers.description")}
          </TideText>

          <CustomHeaderList
            headers={headers}
            onChange={update}
            onCommit={update}
            onAddPreset={() => setShowPresets(true)}
          />

          <TideText variant='caption' color='text3'>
            {t("custom_headers.security_note")}
          </TideText>

          <Button label={t("custom_headers.done")} onPress={onClose} />
        </>
      )}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  back: { flexDirection: "row", alignItems: "center", gap: 4 },
  backTarget: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    marginLeft: -13,
    alignItems: "center",
    justifyContent: "center",
  },
});
