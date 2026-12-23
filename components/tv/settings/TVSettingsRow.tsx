import { StyleSheet, View } from "react-native";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "../TVText";
import { TVSettingsLabel, tvSettingsRow } from "./TVSettingsItem";

/** Something to read, with nothing to do: the remote passes over it. */
export const TVSettingsRow: React.FC<{ label: string; value?: string }> = ({
  label,
  value,
}) => (
  <View style={tvSettingsRow.row}>
    <TVSettingsLabel label={label} color={value ? "text" : "text2"} />
    {value ? (
      <TVText color='text2' numberOfLines={1} style={styles.value}>
        {value}
      </TVText>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  value: { maxWidth: "65%", paddingLeft: scaleSize(16) },
});
