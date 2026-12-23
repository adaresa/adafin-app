import { StyleSheet, View } from "react-native";
import { TV_SNAP_LINE } from "@/constants/TVScroll";
import { scaleSize } from "@/utils/scaleSize";
import { TVKey } from "../TVKey";
import { TVText } from "../TVText";
import {
  type TVSettingsItemBaseProps,
  TVSettingsLabel,
  tvSettingsRow,
} from "./TVSettingsItem";

export interface TVSettingsStepperProps extends TVSettingsItemBaseProps {
  value: number;
  onDecrease: () => void;
  onIncrease: () => void;
  formatValue?: (value: number) => string;
}

export const TVSettingsStepper: React.FC<TVSettingsStepperProps> = ({
  label,
  value,
  onDecrease,
  onIncrease,
  formatValue = String,
  disabled,
  disabledByAdmin,
}) => {
  const isDisabled = disabled || disabledByAdmin;
  const now = formatValue(value);
  return (
    <View
      {...TV_SNAP_LINE}
      style={[tvSettingsRow.row, isDisabled && tvSettingsRow.disabled]}
    >
      <TVSettingsLabel label={label} disabledByAdmin={disabledByAdmin} />
      <TVKey
        icon='minus'
        label={`${label}, ${now}, −`}
        size={64}
        disabled={isDisabled}
        onPress={onDecrease}
      />
      <TVText tabular numberOfLines={1} style={styles.value}>
        {now}
      </TVText>
      <TVKey
        icon='add'
        label={`${label}, ${now}, +`}
        size={64}
        disabled={isDisabled}
        onPress={onIncrease}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  value: { minWidth: scaleSize(110), textAlign: "center" },
});
