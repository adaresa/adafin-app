import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle } from "react-native-svg";
import { clampFraction } from "@/adafin/media/cardModel";
import { tide } from "../colors";
import { glass } from "../glass";
import { hairline, layout } from "../space";
import { GlassPanel } from "./GlassPanel";
import { TideText } from "./TideText";

const RING_SIZE = 74;
const RING_STROKE = 8;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

export interface StorageSummaryProps {
  /** The headline: "20.6 GB". */
  used: string;
  /** Under it, one line each: "Video 20.0 GB · Chapters 578 MB". */
  lines: string[];
  /** Share of the device's space Adafin uses, for the ring (0–1). */
  fraction: number;
  /** VoiceOver's sentence for the whole summary. */
  accessibilityLabel: string;
  /** Settings under a hairline: the one cellular rule. */
  children?: ReactNode;
}

/**
 * The top of Downloads (Direction B's storage card, in glass): a ring of the
 * space used, the total in New York, the split under it, and the cellular
 * rule. The ring is accent because it is progress; no glow behind it.
 */
export function StorageSummary({
  used,
  lines,
  fraction,
  accessibilityLabel,
  children,
}: StorageSummaryProps) {
  const value = clampFraction(fraction);
  return (
    <GlassPanel radius={glass.radiusLarge} style={styles.card}>
      <View style={styles.inner}>
        <View
          style={styles.top}
          accessible
          accessibilityLabel={accessibilityLabel}
        >
          <Svg width={RING_SIZE} height={RING_SIZE}>
            <Circle
              cx={RING_SIZE / 2}
              cy={RING_SIZE / 2}
              r={RING_RADIUS}
              fill='none'
              stroke={tide.track}
              strokeOpacity={0.6}
              strokeWidth={RING_STROKE}
            />
            {value > 0 ? (
              <Circle
                cx={RING_SIZE / 2}
                cy={RING_SIZE / 2}
                r={RING_RADIUS}
                fill='none'
                stroke={tide.accent}
                strokeWidth={RING_STROKE}
                strokeLinecap='round'
                strokeDasharray={`${RING_LENGTH * value} ${RING_LENGTH}`}
                transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
              />
            ) : null}
          </Svg>
          <View style={styles.text}>
            <TideText variant='detailTitle' tabular>
              {used}
            </TideText>
            {lines.map((line) => (
              <TideText
                key={line}
                variant='secondary'
                color='text2'
                tabular
                style={styles.line}
              >
                {line}
              </TideText>
            ))}
          </View>
        </View>
        {children ? (
          <>
            <View style={styles.rule} />
            {children}
          </>
        ) : null}
      </View>
    </GlassPanel>
  );
}

const styles = StyleSheet.create({
  card: { marginHorizontal: layout.screenMargin },
  inner: { padding: 18 },
  top: { flexDirection: "row", alignItems: "center", gap: 16 },
  text: { flex: 1, minWidth: 0 },
  line: { marginTop: 4 },
  rule: {
    height: hairline.width,
    backgroundColor: glass.border,
    marginHorizontal: -18,
    marginVertical: 14,
  },
});
