import type React from "react";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { PressableScale } from "@/design/components/PressableScale";
import { TextField } from "@/design/components/TextField";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { radii, sizes } from "@/design/space";
import { useCustomHeaderRows } from "@/hooks/useCustomHeaderRows";
import {
  type CustomHeader,
  HEADER_PRESETS,
  presetRows,
} from "@/utils/customHeaders";

interface CustomHeaderListProps {
  headers: CustomHeader[];
  // Every keystroke, not persisted.
  onChange: (headers: CustomHeader[]) => void;
  // Persists: on add, remove, toggle and blur.
  onCommit: (headers: CustomHeader[]) => void;
  // Inside a bottom sheet the picker is a second view, not the native alert.
  onAddPreset?: () => void;
  disabled?: boolean;
}

interface HeaderGroup {
  indices: number[];
  preset?: (typeof HEADER_PRESETS)[number];
}

// A gateway's headers only work as a set, so a preset's rows are one block.
function groupHeaders(headers: CustomHeader[]): HeaderGroup[] {
  const groups: HeaderGroup[] = [];

  headers.forEach((header, index) => {
    const preset = header.presetId
      ? HEADER_PRESETS.find((candidate) => candidate.id === header.presetId)
      : undefined;
    const previous = groups.at(-1);

    if (preset && previous?.preset?.id === preset.id) {
      previous.indices.push(index);
      return;
    }

    groups.push({ indices: [index], preset });
  });

  return groups;
}

// Shared by the login screen, network settings and the per-integration selector.
export function CustomHeaderList({
  headers,
  onChange,
  onCommit,
  onAddPreset,
  disabled,
}: CustomHeaderListProps): React.ReactElement {
  const { t } = useTranslation();
  const {
    rowIds,
    updateRow,
    updateRows,
    removeRows,
    appendRows,
    commitIfEdited,
  } = useCustomHeaderRows({ headers, onChange, onCommit });

  const groups = useMemo(() => groupHeaders(headers), [headers]);

  const addPreset = useCallback(() => {
    if (onAddPreset) {
      onAddPreset();
      return;
    }

    Alert.alert(t("custom_headers.presets_title"), undefined, [
      ...HEADER_PRESETS.map((preset) => ({
        text: preset.label,
        onPress: () => appendRows(presetRows(preset)),
      })),
      { text: t("common.cancel"), style: "cancel" as const },
    ]);
  }, [appendRows, onAddPreset, t]);

  // Otherwise Android offers the saved account from the password manager.
  const notALogin = {
    autoComplete: "off",
    importantForAutofill: "no",
    textContentType: "none",
  } as const;

  const valueField = (index: number, label: string) => (
    <TextField
      label={label}
      password
      value={headers[index].value}
      onChangeText={(value) => updateRow(index, { value })}
      onBlur={commitIfEdited}
      editable={!disabled}
      {...notALogin}
    />
  );

  return (
    <View style={styles.list}>
      {headers.length === 0 ? (
        <TideText variant='secondary' color='text2' style={styles.empty}>
          {t("custom_headers.no_headers")}
        </TideText>
      ) : (
        groups.map((group) => {
          const [first] = group.indices;
          return (
            <View key={rowIds[first]} style={styles.group}>
              {/* Both address the whole group: a gateway's headers only work as a set. */}
              <View style={styles.head}>
                <TideText variant='rowTitle' style={styles.name}>
                  {group.preset?.label ?? t("custom_headers.enabled")}
                </TideText>
                <PressableScale
                  onPress={() => removeRows(group.indices)}
                  disabled={disabled}
                  scale={PRESS_SCALE_SMALL}
                  style={styles.remove}
                  accessibilityRole='button'
                  accessibilityLabel={t("common.remove")}
                >
                  <TideIcon name='trash' size={18} color={tide.danger} />
                </PressableScale>
                <SettingSwitch
                  accessibilityLabel={t("custom_headers.enabled")}
                  value={group.indices.every((index) => headers[index].enabled)}
                  disabled={disabled}
                  onValueChange={(enabled) =>
                    updateRows(group.indices, { enabled }, true)
                  }
                />
              </View>
              {group.preset ? (
                // A preset's header names are fixed, so they name the value.
                group.indices.map((index) => (
                  <View key={rowIds[index]}>
                    {valueField(index, headers[index].key)}
                  </View>
                ))
              ) : (
                <>
                  <TextField
                    label={t("custom_headers.header_key")}
                    value={headers[first].key}
                    onChangeText={(key) => updateRow(first, { key })}
                    onBlur={commitIfEdited}
                    editable={!disabled}
                    {...notALogin}
                  />
                  {valueField(first, t("custom_headers.header_value"))}
                </>
              )}
            </View>
          );
        })
      )}

      <View style={styles.add}>
        <Button
          label={t("custom_headers.add_custom")}
          variant='secondary'
          icon='add'
          disabled={disabled}
          onPress={() => appendRows([{ key: "", value: "", enabled: true }])}
        />
        <Button
          label={t("custom_headers.add_preset")}
          variant='secondary'
          icon='add'
          disabled={disabled}
          onPress={addPreset}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 12 },
  empty: { paddingVertical: 4 },
  group: {
    gap: 10,
    padding: 14,
    paddingTop: 6,
    borderRadius: radii.group,
    borderWidth: 1,
    borderColor: tide.line,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { flex: 1 },
  remove: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  add: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
