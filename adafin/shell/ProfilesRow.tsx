import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { tide } from "@/adafin/design/colors";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { hairline, layout } from "@/adafin/design/space";
import { Image } from "@/components/common/ServerImage";
import useRouter from "@/hooks/useAppRouter";
import { useJellyfin } from "@/providers/JellyfinProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getUserImageUrl } from "@/utils/jellyfin/image/getUserImageUrl";
import {
  getPreviousServers,
  type SavedServerAccount,
} from "@/utils/secureCredentials";
import { SWITCH_ACCOUNT_HREF } from "./routes";

const AVATAR = 56;
const HOME_HREF = "/(auth)/(tabs)/(home)" as const;

/** The saved accounts of the signed-in server, the current one first. */
export const profilesOf = (
  basePath: string | undefined,
  currentUserId: string | undefined,
): SavedServerAccount[] => {
  const server = getPreviousServers().find(
    (saved) => saved.address === basePath,
  );
  const accounts = server?.accounts ?? [];
  return [
    ...accounts.filter((account) => account.userId === currentUserId),
    ...accounts.filter((account) => account.userId !== currentUserId),
  ];
};

/**
 * The profiles row of the account sheet (design brief §3 "Profiles", Kasper's
 * M8 decision 4): this server's saved accounts as avatars, as Netflix and the
 * Apple TV app show them. One without a PIN or password is signed in to at
 * once, keeping the one left saved (as Switch user does); the others go to the
 * Switch user page, which asks for the PIN or password. Shown only when this
 * server has another saved account.
 */
export function ProfilesRow() {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { loginWithSavedCredential } = useJellyfin();
  const [switching, setSwitching] = useState<string | null>(null);
  const basePath = api?.basePath;
  const profiles = profilesOf(basePath, user?.Id ?? undefined);
  if (!basePath || profiles.length < 2) return null;

  const pick = async (account: SavedServerAccount) => {
    if (account.userId === user?.Id || switching) return;
    if (account.securityType !== "none") {
      router.push(SWITCH_ACCOUNT_HREF);
      return;
    }
    setSwitching(account.userId);
    try {
      await loginWithSavedCredential(basePath, account.userId);
      router.dismissTo(HOME_HREF);
    } catch {
      Alert.alert(
        t("adafin.shell.profile_switch_failed_title"),
        t("adafin.shell.profile_switch_failed_message", {
          name: account.username,
        }),
      );
    } finally {
      setSwitching(null);
    }
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityLabel={t("adafin.shell.profiles")}
    >
      {profiles.map((account) => {
        const current = account.userId === user?.Id;
        const uri = getUserImageUrl({
          serverAddress: basePath,
          userId: account.userId,
          primaryImageTag: account.primaryImageTag,
          width: AVATAR * 3,
        });
        return (
          <Pressable
            key={account.userId}
            onPress={() => void pick(account)}
            disabled={current}
            style={({ pressed }) => [styles.profile, pressed && styles.pressed]}
            accessibilityRole='button'
            accessibilityState={{
              selected: current,
              busy: switching === account.userId,
            }}
            accessibilityLabel={
              current
                ? t("adafin.shell.profile_current", { name: account.username })
                : t("adafin.shell.profile_switch", { name: account.username })
            }
          >
            <View style={[styles.avatar, current && styles.current]}>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={styles.image}
                  contentFit='cover'
                  accessibilityIgnoresInvertColors
                />
              ) : (
                <TideIcon name='person' size={26} color={tide.text2} />
              )}
              {switching === account.userId ? (
                <View style={styles.busy}>
                  <ActivityIndicator color={tide.text} />
                </View>
              ) : null}
            </View>
            <TideText
              variant='caption'
              color={current ? "text" : "text2"}
              numberOfLines={1}
              style={styles.name}
            >
              {account.username}
            </TideText>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    gap: 16,
    paddingHorizontal: layout.screenMargin,
    paddingTop: 18,
  },
  profile: { width: AVATAR + 12, alignItems: "center" },
  pressed: { opacity: 0.6 },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: AVATAR / 2,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: tide.surface2,
    borderWidth: hairline.width,
    borderColor: hairline.color,
  },
  // Purple means selection (brief §1).
  current: { borderWidth: 2, borderColor: tide.accent },
  image: { width: AVATAR, height: AVATAR },
  busy: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  name: { marginTop: 6, textAlign: "center" },
});
