import { useTranslation } from "react-i18next";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { TideText } from "@/adafin/design/components/TideText";
import { layout } from "@/adafin/design/space";
import { PreviousServersList } from "@/components/PreviousServersList";
import useRouter from "@/hooks/useAppRouter";
import { useJellyfin } from "@/providers/JellyfinProvider";
import type { SavedServer } from "@/utils/secureCredentials";

const HOME_HREF = "/(auth)/(tabs)/(home)" as const;

/**
 * Switch user or server, from the account sheet: the saved servers and their
 * saved accounts, as the sign-in screen lists them (upstream's
 * PreviousServersList, PIN and password prompts included). A saved account is
 * signed in to directly, as the TV's user switch does, so the account being
 * left keeps its saved sign-in. A server with no saved account, or adding an
 * account, needs the sign-in screen: that signs out first, after asking.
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
            // The sign-in screen opens on this server, as when it is picked
            // there.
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
