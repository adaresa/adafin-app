import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { Loader } from "@/components/Loader";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import {
  AWAITED_TITLE_EVENT,
  ITEM_ADDED_EVENT,
  NOTIFICATION_FAMILIES,
} from "@/constants/Notifications";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { useAwaitedTitles } from "@/hooks/useAwaitedTitles";
import { useMyNotifications } from "@/hooks/useMyNotifications";
import {
  type MyEvent,
  withEvent,
  withFollow,
  withLibrary,
} from "@/utils/notificationPreferences";
import { openNotificationSettings } from "@/utils/openNotificationSettings";
import { EVENT_LABELS } from "./eventLabels";
import { NotificationPauseRow } from "./NotificationPauseRow";
import { NotificationPermissionBanner } from "./NotificationPermissionBanner";

// The plugin only describes what can reach the user, so an empty group is not shown.
export const NotificationsSettings: React.FC = () => {
  const { t } = useTranslation();
  const {
    mine,
    supported,
    isLoading,
    isError,
    update,
    pause,
    resume,
    unmute,
    refetch,
  } = useMyNotifications();
  // Read only where the plugin offers the event: there is nothing to wait for otherwise.
  const awaited = useAwaitedTitles({
    enabled: !!mine?.events.some((event) => event.key === AWAITED_TITLE_EVENT),
  });

  if (!supported) {
    return (
      <TideText variant='bodySmall' color='text2'>
        {t("home.settings.notifications.unsupported")}
      </TideText>
    );
  }

  if (!mine) {
    if (isLoading) return <Loader />;
    if (!isError) return null;
    return (
      <View style={styles.retry}>
        <TideText variant='bodySmall' color='text2'>
          {t("home.settings.notifications.load_failed")}
        </TideText>
        <ListGroup>
          <ListItem
            title={t("home.settings.notifications.try_again")}
            textColor='accent'
            onPress={() => void refetch()}
          />
        </ListGroup>
      </View>
    );
  }

  // An event this build has no name for is left out, but sent back as it was.
  const family = (name: string) =>
    mine.events.filter(
      (event) => event.family === name && EVENT_LABELS[event.key],
    );
  const eventRow = (event: MyEvent) => {
    const label = EVENT_LABELS[event.key];
    return (
      <ListItem
        key={event.key}
        title={t(label.title)}
        subtitle={label.help ? t(label.help) : undefined}
      >
        <SettingSwitch
          testID={`event-${event.key}`}
          value={event.enabled}
          onValueChange={(on) => update(withEvent(mine, event.key, on))}
        />
      </ListItem>
    );
  };

  const newContent = family(NOTIFICATION_FAMILIES.newContent);
  // The libraries narrow this one alone.
  const itemAddedOn = newContent.some(
    (event) => event.key === ITEM_ADDED_EVENT && event.enabled,
  );
  const yours = [
    ...family(NOTIFICATION_FAMILIES.requests),
    ...family(NOTIFICATION_FAMILIES.account),
  ];
  const server = family(NOTIFICATION_FAMILIES.serverAlerts);

  return (
    <View style={styles.groups}>
      <NotificationPermissionBanner />

      <View>
        <NotificationPauseRow
          pause={mine.pause}
          onPause={pause}
          onResume={resume}
        />
      </View>

      {newContent.length > 0 && (
        <>
          <View>
            <ListGroup title={t("home.settings.notifications.groups.new")}>
              {newContent.map(eventRow)}
            </ListGroup>
          </View>

          {mine.libraries.length > 0 && (
            <View>
              <ListGroup
                description={t("home.settings.notifications.libraries_footer")}
              >
                {mine.libraries.map((library) => (
                  <ListItem
                    key={library.id}
                    title={library.name}
                    disabled={!itemAddedOn}
                  >
                    <SettingSwitch
                      testID={`library-${library.id}`}
                      value={library.enabled}
                      disabled={!itemAddedOn}
                      onValueChange={(on) =>
                        update(withLibrary(mine, library.id, on))
                      }
                    />
                  </ListItem>
                ))}
              </ListGroup>
            </View>
          )}

          <View>
            <ListGroup
              title={t("home.settings.notifications.groups.follow")}
              description={t("home.settings.notifications.follow.footer")}
            >
              <ListItem
                title={t("home.settings.notifications.follow.favorites")}
                subtitle={t(
                  "home.settings.notifications.follow.favorites_help",
                )}
              >
                <SettingSwitch
                  value={mine.follow.favorites}
                  onValueChange={(on) =>
                    update(withFollow(mine, { ...mine.follow, favorites: on }))
                  }
                />
              </ListItem>
              <ListItem
                title={t("home.settings.notifications.follow.started")}
                subtitle={t("home.settings.notifications.follow.started_help")}
              >
                <SettingSwitch
                  value={mine.follow.started}
                  onValueChange={(on) =>
                    update(withFollow(mine, { ...mine.follow, started: on }))
                  }
                />
              </ListItem>
            </ListGroup>
          </View>
        </>
      )}

      {mine.mutedShows.length > 0 && (
        <View>
          <ListGroup title={t("home.settings.notifications.groups.muted")}>
            {mine.mutedShows.map((show) => (
              <ListItem
                key={show.id}
                title={show.name}
                onPress={() => unmute(show.id)}
              >
                <TideText variant='rowTitle' color='accentText'>
                  {t("home.settings.notifications.muted.turn_back_on")}
                </TideText>
              </ListItem>
            ))}
          </ListGroup>
        </View>
      )}

      {yours.length > 0 && (
        <View>
          <ListGroup title={t("home.settings.notifications.groups.yours")}>
            {yours.map(eventRow)}
          </ListGroup>
        </View>
      )}

      {!!awaited.titles?.length && (
        <View>
          <ListGroup title={t("home.settings.notifications.groups.awaited")}>
            {awaited.titles.map((title) => (
              <ListItem
                key={`${title.mediaType}-${title.tmdbId}`}
                title={title.title}
                subtitle={
                  title.arrived
                    ? t("home.settings.notifications.awaited.arrived")
                    : title.year?.toString()
                }
                onPress={() => awaited.remove(title.mediaType, title.tmdbId)}
              >
                <TideText variant='rowTitle' color='accentText'>
                  {t("home.settings.notifications.awaited.stop")}
                </TideText>
              </ListItem>
            ))}
          </ListGroup>
        </View>
      )}

      {server.length > 0 && (
        <View>
          <ListGroup title={t("home.settings.notifications.groups.server")}>
            {server.map(eventRow)}
          </ListGroup>
        </View>
      )}

      {Platform.OS === "android" && (
        <View>
          <ListGroup>
            <ListItem
              title={t("home.settings.notifications.sound.title")}
              subtitle={t("home.settings.notifications.sound.help")}
              showArrow
              onPress={() => void openNotificationSettings()}
            />
          </ListGroup>
        </View>
      )}

      <TideText variant='caption' color='text3' style={styles.footer}>
        {t("home.settings.notifications.account_footer")}
      </TideText>
    </View>
  );
};

const styles = StyleSheet.create({
  groups: { gap: layout.sectionGapAbove },
  retry: { gap: 16 },
  footer: { marginHorizontal: 4 },
});
