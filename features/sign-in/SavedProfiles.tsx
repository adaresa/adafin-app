import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline } from "@/design/space";
import { getUserImageUrl } from "@/utils/jellyfin/image/getUserImageUrl";
import type {
  SavedServer,
  SavedServerAccount,
} from "@/utils/secureCredentials";

const AVATAR = 88;

export interface SavedProfile {
  server: SavedServer;
  account: SavedServerAccount;
}

/** Every account saved on this phone, server by server. */
export const savedProfiles = (servers: SavedServer[]): SavedProfile[] =>
  servers.flatMap((server) =>
    (server.accounts ?? []).map((account) => ({ server, account })),
  );

interface SavedProfilesProps {
  profiles: SavedProfile[];
  /** The account being signed in to. */
  busy: SavedProfile | null;
  onPick: (profile: SavedProfile) => void;
  onAdd: () => void;
}

/** The people who sign in on this phone, one tap each. */
export function SavedProfiles({
  profiles,
  busy,
  onPick,
  onAdd,
}: SavedProfilesProps) {
  const { t } = useTranslation();
  // The server is worth naming only when there is more than one.
  const severalServers =
    new Set(profiles.map(({ server }) => server.address)).size > 1;

  // Three people and Add account make two even rows, not a row of three and one.
  const inPairs = profiles.length === 3;

  return (
    <View style={[styles.grid, inPairs && styles.pairs]}>
      {profiles.map((profile) => {
        const { server, account } = profile;
        const key = `${server.address} ${account.userId}`;
        const signingIn =
          busy?.account.userId === account.userId &&
          busy.server.address === server.address;
        const uri = getUserImageUrl({
          serverAddress: server.address,
          userId: account.userId,
          primaryImageTag: account.primaryImageTag,
          width: AVATAR * 3,
        });
        const serverName = server.name || server.address;
        return (
          <PressableScale
            key={key}
            onPress={() => onPick(profile)}
            disabled={busy !== null}
            style={styles.profile}
            accessibilityRole='button'
            accessibilityState={{ busy: signingIn }}
            accessibilityLabel={t("login.log_in_as", {
              name: account.username,
              server: serverName,
            })}
          >
            <View style={styles.avatar}>
              {/* Under the picture, for one that fails to load. */}
              <TideText variant='largeTitle' color='text2'>
                {account.username.slice(0, 1).toUpperCase()}
              </TideText>
              {uri ? (
                <Image
                  source={{ uri }}
                  style={styles.image}
                  contentFit='cover'
                  accessibilityIgnoresInvertColors
                />
              ) : null}
              {signingIn ? (
                <View style={styles.busy}>
                  <ActivityIndicator color={tide.text} />
                </View>
              ) : null}
            </View>
            <View style={styles.nameLine}>
              {account.securityType === "none" ? null : (
                <TideIcon name='lock' size={12} color={tide.text2} />
              )}
              <TideText
                variant='rowTitle'
                numberOfLines={1}
                style={styles.name}
              >
                {account.username}
              </TideText>
            </View>
            {severalServers ? (
              <TideText variant='caption' color='text2' numberOfLines={1}>
                {serverName}
              </TideText>
            ) : null}
          </PressableScale>
        );
      })}
      <PressableScale
        onPress={onAdd}
        disabled={busy !== null}
        style={styles.profile}
        accessibilityRole='button'
        accessibilityLabel={t("server.add_account")}
      >
        <View style={[styles.avatar, styles.add]}>
          <TideIcon name='add' size={28} color={tide.text2} />
        </View>
        <TideText variant='rowTitle' color='text2' style={styles.addLabel}>
          {t("server.add_account")}
        </TideText>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: 16,
    rowGap: 24,
  },
  pairs: { maxWidth: (AVATAR + 12) * 2 + 16, alignSelf: "center" },
  profile: { width: AVATAR + 12, alignItems: "center" },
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
  add: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: tide.outline,
  },
  image: { ...StyleSheet.absoluteFill },
  busy: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  nameLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 10,
  },
  name: { flexShrink: 1 },
  // Large text wraps it.
  addLabel: { marginTop: 10, textAlign: "center" },
});
