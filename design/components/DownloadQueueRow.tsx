import { Pressable, StyleSheet, View } from "react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { glass } from "../glass";
import { hairline, layout } from "../space";
import { CardImage } from "./CardImage";
import { DownloadControl, type DownloadControlProps } from "./DownloadControl";
import { GlassPanel } from "./GlassPanel";
import { KindMarker } from "./KindMarker";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";

const QUEUE_THUMB_WIDTH = 104;

export interface DownloadQueueRowProps {
  card: CardModel;
  detail: string;
  meta: string;
  /** `waiting` and `danger` colour the meta line (Wi-Fi, a failure). */
  metaTone?: "normal" | "waiting" | "danger";
  rate?: string;
  download: DownloadControlProps;
  /** A row standing for several downloads: a tap on it lists them, each with its own cancel. */
  group?: DownloadQueueGroup;
}

export interface DownloadQueueGroup {
  expanded: boolean;
  onToggle: () => void;
  /** Spoken hints for the tap: what it will do now. */
  showHint: string;
  hideHint: string;
  items: readonly {
    key: string;
    label: string;
    cancelLabel: string;
    onCancel: () => void;
  }[];
}

/**
 * One job in the Downloads queue. The card and its control are separate VoiceOver elements.
 * A long press anywhere on the row opens the control's menu, not only on the 44 pt glyph.
 */
export function DownloadQueueRow({
  card,
  detail,
  meta,
  metaTone = "normal",
  rate,
  download,
  group,
}: DownloadQueueRowProps) {
  return (
    <GlassPanel style={styles.card}>
      <View style={styles.row}>
        <Pressable
          style={styles.main}
          onPress={group?.onToggle}
          onLongPress={download.onLongPress}
          testID='download-queue-row'
          accessible
          accessibilityRole={group ? "button" : undefined}
          accessibilityState={group ? { expanded: group.expanded } : undefined}
          accessibilityHint={
            group
              ? group.expanded
                ? group.hideHint
                : group.showHint
              : undefined
          }
          accessibilityLabel={[card.title, detail, meta, rate]
            .filter(Boolean)
            .join(", ")}
        >
          <View style={styles.thumb}>
            <CardImage image={card.wide} placeholder={card.title} radius={12} />
          </View>
          <View style={styles.text}>
            <TideText variant='rowTitle' numberOfLines={1}>
              {card.title}
            </TideText>
            <View style={styles.detail}>
              <KindMarker
                kind={card.mediaKind}
                label={detail}
                variant='secondary'
              />
            </View>
            <View style={styles.metaLine}>
              <TideText
                variant='caption'
                color={
                  metaTone === "waiting"
                    ? "waiting"
                    : metaTone === "danger"
                      ? "danger"
                      : "text3"
                }
                tabular
                numberOfLines={1}
                style={styles.metaText}
              >
                {meta}
              </TideText>
              {group ? (
                <View style={group.expanded ? styles.chevronOpen : undefined}>
                  <TideIcon name='chevronDown' size={14} color={tide.text3} />
                </View>
              ) : null}
            </View>
            {rate ? (
              <TideText
                variant='caption'
                color='text3'
                tabular
                numberOfLines={1}
              >
                {rate}
              </TideText>
            ) : null}
          </View>
        </Pressable>
        <DownloadControl {...download} />
      </View>
      {group?.expanded ? (
        <View style={styles.list}>
          {group.items.map((item) => (
            <View key={item.key} style={styles.item}>
              <TideText
                variant='secondary'
                color='text2'
                numberOfLines={1}
                style={styles.itemLabel}
              >
                {item.label}
              </TideText>
              <Pressable
                onPress={item.onCancel}
                hitSlop={10}
                style={styles.itemCancel}
                accessibilityRole='button'
                accessibilityLabel={`${item.cancelLabel}, ${item.label}`}
                testID='download-queue-item-cancel'
              >
                <TideIcon name='close' size={16} color={tide.text3} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </GlassPanel>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: layout.screenMargin,
    marginBottom: 10,
    borderRadius: glass.radius,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    paddingRight: 4,
  },
  main: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: QUEUE_THUMB_WIDTH },
  text: { flex: 1, minWidth: 0 },
  detail: { marginTop: 2 },
  metaLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 3,
  },
  metaText: { flexShrink: 1 },
  chevronOpen: { transform: [{ rotate: "180deg" }] },
  list: {
    borderTopWidth: hairline.width,
    borderTopColor: hairline.color,
    marginHorizontal: 10,
    paddingVertical: 4,
  },
  item: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 40,
    gap: 8,
  },
  itemLabel: { flex: 1, minWidth: 0 },
  itemCancel: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
});
