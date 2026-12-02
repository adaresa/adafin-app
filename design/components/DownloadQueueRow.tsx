import { StyleSheet, View } from "react-native";
import type { CardModel } from "@/adafin/media/cardModel";
import { glass } from "../glass";
import { layout } from "../space";
import { CardImage } from "./CardImage";
import { DownloadControl, type DownloadControlProps } from "./DownloadControl";
import { GlassPanel } from "./GlassPanel";
import { KindMarker } from "./KindMarker";
import { TideText } from "./TideText";

/** The thumbnail of a queue row (mockup B: 104). */
const QUEUE_THUMB_WIDTH = 104;

export interface DownloadQueueRowProps {
  /** What is downloading: its title, artwork and kind. */
  card: CardModel;
  /** Which unit: "S2 · E4 · The Undertow", "Chapters 54–57". */
  detail: string;
  /** How far: "1.3 of 2.1 GB", "12 of 61 pages", "Waiting for Wi-Fi". */
  meta: string;
  /** `waiting` and `danger` colour the meta line (Wi-Fi, a failure). */
  metaTone?: "normal" | "waiting" | "danger";
  /** While it downloads: "2.4 MB/s · 6 min left". */
  rate?: string;
  download: DownloadControlProps;
}

/**
 * One job in the Downloads queue, as a glass card (Direction B's Downloads
 * layout in Liquid Glass): the unit's still, its title, which unit, how far,
 * and the download control. The card and the control are separate VoiceOver
 * elements.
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
        <View
          style={styles.main}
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
        </View>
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
