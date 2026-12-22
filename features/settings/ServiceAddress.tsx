import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { ServerUrlStatusText } from "@/components/common/ServerUrlStatusText";
import { TextField } from "@/design/components/TextField";
import { TideText } from "@/design/components/TideText";
import type { ServerUrlResolverState } from "@/hooks/useServerUrlResolver";

interface ServiceAddressProps {
  label: string;
  example: string;
  hint: string;
  /** Opens the service's own site. */
  link: string;
  onLink: () => void;
  lockedByAdmin: boolean;
  editable: boolean;
  value: string;
  resolver: ServerUrlResolverState;
  onChangeText: (text: string) => void;
  onBlur: () => void;
}

/** A plugin's address, what was found at it and where to read about it. */
export function ServiceAddress({
  label,
  example,
  hint,
  link,
  onLink,
  lockedByAdmin,
  editable,
  value,
  resolver,
  onChangeText,
  onBlur,
}: ServiceAddressProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <TextField
        label={label}
        example={example}
        editable={editable}
        style={editable ? null : styles.off}
        value={value}
        keyboardType='url'
        returnKeyType='done'
        textContentType='URL'
        onChangeText={onChangeText}
        onBlur={onBlur}
      />
      <ServerUrlStatusText state={resolver} style={styles.text} />
      <TideText variant='caption' color='text3' style={styles.text}>
        {lockedByAdmin ? t("home.settings.disabled_by_admin") : hint}{" "}
        <TideText
          variant='caption'
          color='accentText'
          accessibilityRole='link'
          onPress={onLink}
        >
          {link}
        </TideText>
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 8 },
  off: { opacity: 0.5 },
  text: { marginHorizontal: 4 },
});
