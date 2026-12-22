import type React from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View, type ViewProps } from "react-native";
import { TideText } from "@/design/components/TideText";

/** Locks a whole group, and says that the server's administrator did. */
const DisabledSetting: React.FC<
  { disabled: boolean; showText?: boolean } & ViewProps
> = ({ disabled = false, showText = true, children, ...props }) => {
  const { t } = useTranslation();
  return (
    <View
      pointerEvents={disabled ? "none" : "auto"}
      style={disabled ? styles.disabled : null}
    >
      <View {...props}>
        {children}
        {disabled && showText ? (
          <TideText variant='caption' color='text2' style={styles.hint}>
            {t("home.settings.disabled_by_admin")}
          </TideText>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  disabled: { opacity: 0.5 },
  hint: { marginTop: 8, marginHorizontal: 4 },
});

export default DisabledSetting;
