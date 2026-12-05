import { useTranslation } from "react-i18next";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PreviousServersList } from "@/components/PreviousServersList";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { useJellyfin } from "@/providers/JellyfinProvider";
import type { SavedServer } from "@/utils/secureCredentials";

const HOME_HREF = "/(auth)/(tabs)/(home)" as const;

/**
 * A saved account is signed in to directly, so the account left keeps its
 * saved sign-in. Anything else needs the sign-in screen, which signs out first.
 */
export function SwitchAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { loginWithSavedCredential, loginWithPassword, logout, setServer } =
    useJellyfin();

  const backHome = () => router.dismissTo(HOME_HREF);

  const signOutTo = (server: SavedServer) =>
    Alert.alert(
      t("adafin.shell.sign_in_elsewhere_title"),
      t("adafin.shell.sign_in_elsewhere_message", {
        server: server.name || server.address,
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.settings.log_out_button"),
          style: "destructive",
          onPress: async () => {
            await logout();
            await setServer({ address: server.address });
          },
        },
      ],
    );

  return (
    <ScrollView
      style={styles.screen}
      contentInsetAdjustmentBehavior='automatic'
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
    >
      <View style={styles.body}>
        <TideText variant='secondary' color='text2' style={styles.hint}>
          {t("adafin.shell.switch_account_hint")}
        </TideText>
        <PreviousServersList
          onServerSelect={signOutTo}
          onQuickLogin={async (serverUrl, userId) => {
            await loginWithSavedCredential(serverUrl, userId);
            backHome();
          }}
          onPasswordLogin={async (serverUrl, username, password) => {
            await loginWithPassword(serverUrl, username, password);
            backHome();
          }}
          onAddAccount={signOutTo}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  body: { paddingHorizontal: layout.screenMargin, paddingTop: 8 },
  hint: { marginBottom: 12 },
});
