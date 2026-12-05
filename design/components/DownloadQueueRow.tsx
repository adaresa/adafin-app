import { Pressable, StyleSheet, View } from "react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { glass } from "../glass";
import { layout } from "../space";
import { CardImage } from "./CardImage";
import { DownloadControl, type DownloadControlProps } from "./DownloadControl";
import { GlassPanel } from "./GlassPanel";
import { KindMarker } from "./KindMarker";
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
}: DownloadQueueRowProps) {
  return (
    <GlassPanel style={styles.card}>
      <View style={styles.row}>
        <Pressable
          style={styles.main}
          onLongPress={download.onLongPress}
          testID='download-queue-row'
          accessible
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
              style={styles.meta}
            >
              {meta}
            </TideText>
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
  meta: { marginTop: 3 },
});
