import { type FC, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { SyncPlayOptions } from "@/features/syncplay/SyncPlayControls";
import { SyncPlayQueue } from "@/features/syncplay/SyncPlayQueue";
import { useSyncPlayQueueItems } from "@/features/syncplay/useSyncPlayQueueItems";
import { useSyncPlay } from "@/providers/SyncPlayProvider";
import { usePanelEndPadding } from "./PlayerPanel";

/** The group being watched with. Its play and skip buttons are the player's own. */
export const GroupPanel: FC<{ onDone: () => void }> = ({ onDone }) => {
  const { t } = useTranslation();
  const end = usePanelEndPadding();
  const { group, connected, busy, requestStop, leaveGroup } = useSyncPlay();
  const { items } = useSyncPlayQueueItems();
  const [dragging, setDragging] = useState(false);
  if (!group) return null;
  const blocked = !connected || busy;
  return (
    <ScrollView
      scrollEnabled={!dragging}
      contentContainerStyle={[styles.content, { paddingBottom: end }]}
    >
      <View style={styles.who}>
        <TideText variant='sectionTitle' accessibilityRole='header'>
          {group.GroupName}
        </TideText>
        <TideText variant='bodySmall' color='text2'>
          {connected
            ? group.Participants.join(", ") || t("syncplay.no_participants")
            : t("syncplay.reconnecting")}
        </TideText>
      </View>
      <SyncPlayQueue items={items} onDragActiveChange={setDragging} />
      <SyncPlayOptions />
      <ListGroup>
        <ListItem
          icon='stop'
          title={t("syncplay.stop_for_everyone")}
          disabled={blocked}
          onPress={() => void requestStop().catch(() => {})}
        />
        <ListItem
          icon='signOut'
          title={t("syncplay.leave")}
          textColor='red'
          disabled={blocked}
          onPress={() =>
            void leaveGroup()
              .then(onDone)
              .catch(() => {})
          }
        />
      </ListGroup>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  who: { gap: 4 },
  content: { gap: 20, paddingHorizontal: layout.screenMargin, paddingTop: 4 },
});
