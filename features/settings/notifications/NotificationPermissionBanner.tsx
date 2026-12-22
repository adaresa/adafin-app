import type * as NotificationsType from "expo-notifications";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Platform, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideText } from "@/design/components/TideText";
import { radii } from "@/design/space";
import { openNotificationSettings } from "@/utils/openNotificationSettings";

// Left out of TV builds (react-native.config.js), where loading it fails as the app starts.
const Notifications = Platform.isTV
  ? null
  : (require("expo-notifications") as typeof NotificationsType);

export const NotificationPermissionBanner: React.FC = () => {
  const { t } = useTranslation();
  const [blocked, setBlocked] = useState(false);

  useEffect(() => {
    // Null on TV, which has no notification permission to ask about.
    const notifications = Notifications;
    if (!notifications) return;
    const check = () =>
      notifications
        .getPermissionsAsync()
        .then(({ status }) => setBlocked(status !== "granted"));
    void check();
    // Back from the system settings, the answer may have changed.
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => subscription.remove();
  }, []);

  if (!blocked) return null;

  return (
    <View style={styles.banner}>
      <TideText variant='rowTitle'>
        {t("home.settings.notifications.blocked.title")}
      </TideText>
      <TideText variant='secondary' color='text2'>
        {t("home.settings.notifications.blocked.body")}
      </TideText>
      <Button
        label={t("home.settings.notifications.blocked.open")}
        variant='secondary'
        onPress={() => void openNotificationSettings()}
        style={styles.open}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    gap: 4,
    padding: 16,
    borderRadius: radii.group,
    borderWidth: 1,
    borderColor: tide.waiting,
    backgroundColor: tide.surface,
  },
  open: { marginTop: 10 },
});
