import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { useCustomHeaderRows } from "@/hooks/useCustomHeaderRows";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import {
  type CustomHeader,
  HEADER_PRESETS,
  presetRows,
} from "@/utils/customHeaders";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "../TVText";
import { TVSettingsOptionButton } from "./TVSettingsOptionButton";
import { TVSettingsRow } from "./TVSettingsRow";
import { TVSettingsTextInput } from "./TVSettingsTextInput";
import { TVSettingsToggle } from "./TVSettingsToggle";

export interface TVCustomHeaderEditorProps {
  serviceLabel: string;
  headers: CustomHeader[];
  /** Every keystroke; keep the owner's state in sync without persisting. */
  onHeadersChange: (headers: CustomHeader[]) => void;
  /** Persist: fired on structural edits (add / remove / toggle) and on blur. */
  onCommit?: (headers: CustomHeader[]) => void;
  disabled?: boolean;
}

// TV counterpart of `CustomHeaderList`, for TV settings and the TV add-server screen.
export function TVCustomHeaderEditor({
  serviceLabel,
  headers,
  onHeadersChange,
  onCommit,
  disabled,
}: TVCustomHeaderEditorProps): React.ReactElement {
  const { t } = useTranslation();
  const { showOptions } = useTVOptionModal();
  const {
    rowIds,
    updateRow,
    removeRow,
    appendRows,
    replaceRows,
    commitIfEdited,
  } = useCustomHeaderRows({
    headers,
    onChange: onHeadersChange,
    onCommit,
  });

  const addPreset = () => {
    showOptions({
      title: t("custom_headers.presets_title"),
      options: HEADER_PRESETS.map((preset) => ({
        label: preset.label,
        value: preset.id,
        selected: false,
      })),
      onSelect: (presetId) => {
        const preset = HEADER_PRESETS.find((p) => p.id === presetId);
        if (preset) appendRows(presetRows(preset));
      },
    });
  };

  return (
    <View style={{ marginBottom: scaleSize(24), opacity: disabled ? 0.4 : 1 }}>
      <TVText variant='label' style={styles.service}>
        {serviceLabel}
      </TVText>

      {headers.length === 0 ? (
        <TVSettingsRow label={t("custom_headers.no_headers")} />
      ) : (
        headers.map((header, index) => (
          <View key={rowIds[index]} style={{ marginBottom: scaleSize(12) }}>
            <TVSettingsToggle
              label={header.key || t("custom_headers.header_key")}
              value={header.enabled}
              disabled={disabled}
              onToggle={(enabled) => updateRow(index, { enabled }, true)}
            />
            <TVSettingsTextInput
              label={t("custom_headers.header_key")}
              value={header.key}
              placeholder={t("custom_headers.header_name_placeholder")}
              disabled={disabled}
              onChangeText={(key) => updateRow(index, { key })}
              onBlur={commitIfEdited}
            />
            <TVSettingsTextInput
              label={t("custom_headers.header_value")}
              value={header.value}
              placeholder={t("custom_headers.header_value_placeholder")}
              disabled={disabled}
              onChangeText={(value) => updateRow(index, { value })}
              onBlur={commitIfEdited}
              secureTextEntry
            />
            <TVSettingsOptionButton
              label={t("common.remove")}
              disabled={disabled}
              onPress={() => removeRow(index)}
            />
          </View>
        ))
      )}

      <TVSettingsOptionButton
        label={t("custom_headers.add_preset")}
        disabled={disabled}
        onPress={addPreset}
      />
      <TVSettingsOptionButton
        label={t("custom_headers.add_custom")}
        disabled={disabled}
        onPress={() => appendRows([{ key: "", value: "", enabled: true }])}
      />
      {headers.length > 0 ? (
        <TVSettingsOptionButton
          label={t("custom_headers.clear_headers")}
          disabled={disabled}
          onPress={() => replaceRows([])}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  service: {
    marginTop: scaleSize(16),
    marginBottom: scaleSize(8),
    marginLeft: scaleSize(28),
  },
});
