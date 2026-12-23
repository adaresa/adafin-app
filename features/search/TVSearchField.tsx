import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { tide, withAlpha } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { radii } from "@/design/space";
import { scaleSize } from "@/utils/scaleSize";

/** Android TV's search field: the remote stands on it, and OK opens the keyboard. */
export function TVSearchField({
  placeholder,
  onChangeText,
}: {
  placeholder: string;
  onChangeText: (text: string) => void;
}) {
  const typography = useScaledTVTypography();
  const [lit, setLit] = useState(false);
  return (
    <View style={[styles.field, lit && styles.lit]}>
      <TideIcon
        name='search'
        size={scaleSize(36)}
        color={lit ? tide.text : tide.text2}
      />
      <TextInput
        style={[styles.input, { fontSize: typography.body }]}
        placeholder={placeholder}
        placeholderTextColor={tide.text2}
        onChangeText={onChangeText}
        onFocus={() => setLit(true)}
        onBlur={() => setLit(false)}
        returnKeyType='search'
        autoCorrect={false}
        defaultValue=''
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(20),
    minHeight: scaleSize(84),
    paddingHorizontal: scaleSize(32),
    borderRadius: radii.capsule,
    borderWidth: scaleSize(4),
    borderColor: "transparent",
    backgroundColor: withAlpha(tide.text, 0.1),
  },
  lit: { borderColor: tide.text },
  input: { flex: 1, padding: 0, color: tide.text },
});
