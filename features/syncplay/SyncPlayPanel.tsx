import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { SHEET_PADDING } from "@/constants/Values";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { SheetClose } from "@/design/components/SheetHeader";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import type { SyncPlaySeed } from "@/features/syncplay/types";
import type { SyncPlayGroup } from "@/providers/SyncPlayProvider";
import { SyncPlayOptions, SyncPlayPlayback } from "./SyncPlayControls";
import { SyncPlayQueue } from "./SyncPlayQueue";
import { syncPlayGroupIsPlaying, useSyncPlayPanel } from "./useSyncPlayPanel";
import { useSyncPlayQueueItems } from "./useSyncPlayQueueItems";

interface Props {
  seed?: SyncPlaySeed;
  onClose?: () => void;
  /** A queue entry is being dragged: whatever scrolls the panel should not. */
  onQueueDragChange?: (dragging: boolean) => void;
}

/** SyncPlay outside the player, on phones and tablets: groups to join or start, or the current one. TV: TVSyncPlaySheet. */
export function SyncPlayPanel({ seed, onClose, onQueueDragChange }: Props) {
  const { t } = useTranslation();
  const panel = useSyncPlayPanel(seed);
  const { sync, available, others, idle, memberLine } = panel;
  const { group, groupState, canCreate, connected, busy, error } = sync;
  const {
    items,
    failed: titlesFailed,
    retry: retryTitles,
  } = useSyncPlayQueueItems();

  const join = (entry: SyncPlayGroup) =>
    void panel
      .join(entry)
      // The player opens over a group that is playing and covers this panel.
      .then(() => syncPlayGroupIsPlaying(entry) && onClose?.())
      .catch(() => {});

  const blocked = !available || busy;

  const heading = (title: string, line?: string, testID?: string) => (
    <View style={styles.heading}>
      <View style={styles.titleRow}>
        <TideText
          testID={testID}
          variant='sectionTitle'
          accessibilityRole='header'
          numberOfLines={2}
          style={styles.title}
        >
          {title}
        </TideText>
        {busy && (
          <ActivityIndicator testID='syncplay-loading' color={tide.text2} />
        )}
        {onClose ? <SheetClose onPress={onClose} /> : null}
      </View>
      {line ? (
        <TideText variant='bodySmall' color='text2'>
          {line}
        </TideText>
      ) : null}
    </View>
  );

  const notices = (
    <>
      {!available && (
        <TideText
          testID='syncplay-unavailable'
          variant='bodySmall'
          color='text2'
        >
          {sync.supported
            ? t("syncplay.disconnected")
            : t("syncplay.unavailable")}
        </TideText>
      )}
      {error && (
        <View testID='syncplay-error' style={styles.error}>
          <TideText variant='bodySmall' color='danger'>
            {error}
          </TideText>
          <Button
            testID='syncplay-retry'
            variant='secondary'
            label={t("syncplay.retry")}
            disabled={blocked}
            onPress={panel.retry}
          />
        </View>
      )}
    </>
  );

  if (group && panel.showingGroup)
    return (
      <View testID='syncplay-panel' style={styles.panel}>
        {heading(
          group.GroupName,
          memberLine(group, groupState),
          "syncplay-current-group",
        )}
        {notices}
        <SyncPlayPlayback items={items} onClose={onClose} />
        {titlesFailed && (
          <Button
            testID='syncplay-queue-titles-retry'
            variant='secondary'
            label={t("syncplay.retry")}
            onPress={retryTitles}
          />
        )}
        <SyncPlayQueue items={items} onDragActiveChange={onQueueDragChange} />
        <SyncPlayOptions />
        <ListGroup>
          <ListItem
            testID='syncplay-controls-stop'
            icon='stop'
            title={t("syncplay.stop_for_everyone")}
            disabled={!connected || busy || idle}
            onPress={() => void sync.requestStop().catch(() => {})}
          />
          <ListItem
            testID='syncplay-switch'
            icon='switchAccount'
            title={t("syncplay.switch_group")}
            disabled={blocked}
            onPress={panel.startSwitching}
          />
          <ListItem
            testID='syncplay-leave'
            icon='signOut'
            title={t("syncplay.leave")}
            textColor='red'
            disabled={!connected || busy}
            onPress={() => void sync.leaveGroup().catch(() => {})}
          />
        </ListGroup>
      </View>
    );

  return (
    <View testID='syncplay-panel' style={styles.panel}>
      {group
        ? heading(t("syncplay.switch_group"))
        : heading(
            t("adafin.detail.menu.watch_together"),
            panel.seedLine ?? t("syncplay.how_to_play"),
          )}
      {notices}
      {group ? (
        <Button
          testID='syncplay-back'
          variant='quiet'
          label={t("syncplay.back_to_group", { name: group.GroupName })}
          onPress={panel.stopSwitching}
        />
      ) : (
        canCreate && (
          <Button
            testID='syncplay-create'
            label={t("syncplay.new_group")}
            disabled={blocked}
            onPress={panel.create}
          />
        )
      )}
      {others.length === 0 ? (
        <TideText testID='syncplay-empty' variant='bodySmall' color='text2'>
          {t(group ? "syncplay.no_other_groups" : "syncplay.no_groups")}
        </TideText>
      ) : (
        <ListGroup title={t("syncplay.groups_on_server")}>
          {others.map((entry) => (
            <ListItem
              key={entry.GroupId}
              title={entry.GroupName}
              subtitle={memberLine(entry, entry.State)}
            >
              <Button
                testID={`syncplay-join-${entry.GroupId}`}
                variant='secondary'
                label={t("syncplay.join")}
                accessibilityLabel={`${t("syncplay.join")} ${entry.GroupName}`}
                disabled={blocked}
                onPress={() => join(entry)}
              />
            </ListItem>
          ))}
        </ListGroup>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // On the margin of the app's other sheets, a little wider than a menu's.
  panel: { gap: 20, paddingHorizontal: layout.screenMargin - SHEET_PADDING },
  heading: { gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  title: { flex: 1 },
  error: { gap: 12 },
});
