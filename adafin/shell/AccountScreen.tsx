import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/adafin/design/colors";
import { AdafinMark } from "@/adafin/design/components/AdafinMark";
import {
  TideIcon,
  type TideIconName,
} from "@/adafin/design/components/TideIcon";
import { TideText } from "@/adafin/design/components/TideText";
import { hairline, layout, radii, sizes } from "@/adafin/design/space";
import { SEARCH_REQUESTS_HREF } from "@/adafin/search/routes";
import { CustomLinksGroup } from "@/components/more/CustomLinksGroup";
import useRouter from "@/hooks/useAppRouter";
import { useSeerr } from "@/hooks/useSeerr";
import { useJellyfin } from "@/providers/JellyfinProvider";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { useSettings } from "@/utils/atoms/settings";
import { getPreviousServers } from "@/utils/secureCredentials";
import { showsWatchlists } from "@/utils/tvTabs";
import { AccountAvatar } from "./AccountButton";
import { ProfilesRow } from "./ProfilesRow";
import {
  ABOUT_HREF,
  DOWNLOAD_SETTINGS_HREF,
  SESSIONS_HREF,
  SETTINGS_HREF,
  SWITCH_ACCOUNT_HREF,
  WATCH_FAVORITES_HREF,
  WATCH_WATCHLISTS_HREF,
} from "./routes";

const AVATAR_SIZE = 76;
const CLOSE_SIZE = 30;

/** "Home server · jellyfin.example.com", or just the host. */
export const serverLine = (basePath?: string, name?: string) => {
  if (!basePath) return name ?? "";
  let host = basePath;
  try {
    host = new URL(basePath).host || basePath;
  } catch {
    // Not a URL we can parse: show it as it is.
  }
  return name && name !== host && name !== basePath
    ? `${name} · ${host}`
    : host;
};

/**
 * The account sheet (design brief §2.1, mockup A): who is signed in to which
 * server, switching account or server, and everything the More tab held:
 * Favorites, Watchlists, custom links, Sessions, Settings, About. Downloads'
 * settings get a page of their own. The sheet is the root of the modal
 * `(account)` stack, so these pages open inside it; Favorites and Watchlists
 * open in the Watch tab instead (M10 makes them its chips).
 */
export function AccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const { settings } = useSettings();
  const { logout } = useJellyfin();
  const { seerrApi } = useSeerr();

  const savedName = getPreviousServers().find(
    (server) => server.address === api?.basePath,
  )?.name;

  // A Watch page opened from here has Watch's root under it (the anchor),
  // so it has a back button and the tab is not left stuck on it.
  const openInWatch = (
    href: typeof WATCH_FAVORITES_HREF | typeof WATCH_WATCHLISTS_HREF,
  ) => router.navigate(href, { withAnchor: true });
  // Your requests live in Search (M13); the same anchor gives them Search's
  // root to go back to.
  const openRequests = () =>
    router.navigate(SEARCH_REQUESTS_HREF, { withAnchor: true });

  const confirmLogOut = () =>
    Alert.alert(
      t("adafin.shell.log_out_title"),
      t("adafin.shell.log_out_message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.settings.log_out_button"),
          style: "destructive",
          onPress: () => {
            logout();
          },
        },
      ],
    );

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
    >
      <View style={[styles.topBar, { paddingTop: insets.top + 8 }]}>
        <View style={styles.brand} accessible accessibilityRole='header'>
          <AdafinMark size={20} color={tide.text} />
          <TideText variant='eyebrow' color='text3'>
            {t("adafin.shell.account")}
          </TideText>
        </View>
        <Pressable
          onPress={() => router.back()}
          style={styles.closeTarget}
          accessibilityRole='button'
          accessibilityLabel={t("adafin.design.close")}
          testID='account-close'
        >
          {({ pressed }) => (
            <View style={[styles.close, pressed && styles.pressed]}>
              <TideIcon name='close' size={14} color={tide.text2} />
            </View>
          )}
        </Pressable>
      </View>

      <View style={styles.identity}>
        <AccountAvatar size={AVATAR_SIZE} />
        <TideText variant='detailTitle' style={styles.name} numberOfLines={2}>
          {user?.Name ?? ""}
        </TideText>
        <TideText variant='secondary' color='text2' numberOfLines={1}>
          {serverLine(api?.basePath, savedName)}
        </TideText>
      </View>

      <ProfilesRow />

      <Group>
        <Row
          icon='switchAccount'
          label={t("adafin.shell.switch_account")}
          onPress={() => router.push(SWITCH_ACCOUNT_HREF)}
        />
      </Group>

      <Group title={t("more.your_media")}>
        <Row
          icon='favorite'
          label={t("tabs.favorites")}
          detail={t("adafin.shell.in_watch")}
          onPress={() => openInWatch(WATCH_FAVORITES_HREF)}
        />
        {showsWatchlists(settings) ? (
          <Row
            icon='watchlist'
            label={t("watchlists.title")}
            detail={t("adafin.shell.in_watch")}
            onPress={() => openInWatch(WATCH_WATCHLISTS_HREF)}
          />
        ) : null}
        {seerrApi ? (
          <Row
            icon='requests'
            label={t("adafin.search.your_requests")}
            detail={t("adafin.shell.in_search")}
            onPress={openRequests}
          />
        ) : null}
      </Group>

      {settings?.showCustomMenuLinks ? (
        <View style={styles.links}>
          <CustomLinksGroup />
        </View>
      ) : null}

      <Group>
        <Row
          icon='settings'
          label={t("tabs.settings")}
          onPress={() => router.push(SETTINGS_HREF)}
        />
        <Row
          icon='download'
          label={t("adafin.shell.download_settings")}
          onPress={() => router.push(DOWNLOAD_SETTINGS_HREF)}
        />
        {user?.Policy?.IsAdministrator ? (
          <Row
            icon='sessions'
            label={t("home.sessions.title")}
            onPress={() => router.push(SESSIONS_HREF)}
          />
        ) : null}
        <Row
          mark
          label={t("adafin.about.title")}
          onPress={() => router.push(ABOUT_HREF)}
        />
      </Group>

      <Group>
        <Row
          icon='signOut'
          label={t("home.settings.log_out_button")}
          danger
          onPress={confirmLogOut}
        />
      </Group>
    </ScrollView>
  );
}

function Group({ title, children }: { title?: string; children: ReactNode }) {
  const rows = (Array.isArray(children) ? children : [children]).filter(
    Boolean,
  );
  return (
    <View style={styles.group}>
      {title ? (
        <TideText
          variant='eyebrow'
          color='text3'
          style={styles.groupTitle}
          accessibilityRole='header'
        >
          {title}
        </TideText>
      ) : null}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={index}>
            {index > 0 ? <View style={styles.separator} /> : null}
            {row}
          </View>
        ))}
      </View>
    </View>
  );
}

interface RowProps {
  label: string;
  onPress: () => void;
  icon?: TideIconName;
  /** The Adafin mark instead of a glyph (About). */
  mark?: boolean;
  /** Where the row leads, when that is not this sheet: "In Watch". */
  detail?: string;
  danger?: boolean;
}

function Row({ label, onPress, icon, mark, detail, danger }: RowProps) {
  const tint = danger ? tide.danger : tide.text2;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole='button'
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <View style={styles.rowIcon}>
        {mark ? (
          <AdafinMark size={18} color={tide.text2} />
        ) : icon ? (
          <TideIcon name={icon} size={20} color={tint} />
        ) : null}
      </View>
      <TideText
        style={[styles.rowLabel, danger ? styles.danger : null]}
        numberOfLines={1}
      >
        {label}
      </TideText>
      {detail ? (
        <TideText variant='secondary' color='text3' numberOfLines={1}>
          {detail}
        </TideText>
      ) : null}
      {danger ? null : (
        <TideIcon name='chevronRight' size={14} color={tide.text3} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingLeft: layout.screenMargin,
    paddingRight: layout.screenMargin - (sizes.minTarget - CLOSE_SIZE) / 2,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: 8 },
  closeTarget: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  pressed: { opacity: 0.6 },
  identity: {
    alignItems: "center",
    paddingHorizontal: layout.screenMargin,
    paddingTop: 4,
    gap: 4,
  },
  name: { marginTop: 10, textAlign: "center" },
  group: { marginTop: 22, paddingHorizontal: layout.screenMargin },
  groupTitle: { marginBottom: 8, marginLeft: 4 },
  card: {
    borderRadius: radii.group,
    backgroundColor: tide.surface,
    borderWidth: hairline.width,
    borderColor: hairline.color,
    overflow: "hidden",
  },
  separator: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 52,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: sizes.minTarget + 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  rowPressed: { backgroundColor: tide.surface2 },
  rowIcon: { width: 24, alignItems: "center" },
  rowLabel: { flex: 1, fontSize: 15.5, lineHeight: 20 },
  danger: { color: tide.danger },
  links: { marginTop: 22, paddingHorizontal: layout.screenMargin },
});
