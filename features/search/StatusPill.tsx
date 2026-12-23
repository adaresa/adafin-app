import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/design/colors";
import {
  StateTransition,
  type StateTransitionAlign,
} from "@/design/components/StateTransition";
import { TideText } from "@/design/components/TideText";
import { popFrom } from "@/design/motion";
import { radii } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE, type } from "@/design/type";
import {
  type RequestState,
  type RequestTone,
  requestTone,
} from "./requestStatus";

const PILL_PADDING_V = 4;
/** A pill's height at the usual text size: its line and padding. */
export const STATUS_PILL_HEIGHT = type.caption.lineHeight + 2 * PILL_PADDING_V;

/** A request's tones, and a download's: the accent means progress. */
type PillTone = RequestTone | "progress";

const LOOK: Record<PillTone, { fill: string; text: string }> = {
  neutral: { fill: tide.surface2, text: tide.text2 },
  waiting: { fill: withAlpha(tide.waiting, 0.14), text: tide.waiting },
  positive: { fill: withAlpha(tide.positive, 0.15), text: tide.positive },
  progress: { fill: tide.accentSoft, text: tide.accentText },
  danger: { fill: withAlpha(tide.danger, 0.15), text: tide.danger },
};

export const statusColor = (state: RequestState): string =>
  LOOK[requestTone(state)].text;

/**
 * A request's state as a tinted capsule. A change of state cross-fades the
 * word and tint while the capsule takes the new word's width. `label`
 * replaces the state's own word (manhwa requests borrow the tones).
 */
export function StatusPill({
  state,
  label,
  tone,
  align = "end",
  announce = false,
}: {
  state: RequestState;
  label?: string;
  /** Instead of the state's own: "progress" while it downloads. */
  tone?: PillTone;
  /** The edge the pill sits at, which stays put as its width changes. */
  align?: StateTransitionAlign;
  /** Read the new state out when it changes: where it is the screen's news. */
  announce?: boolean;
}) {
  const { t } = useTranslation();
  const look = LOOK[tone ?? requestTone(state)];
  const text = label ?? t(`adafin.search.status.${state}`);
  return (
    <StateTransition
      stateKey={`${state}:${text}`}
      resize
      align={align}
      popFrom={popFrom.label}
      announce={announce ? text : undefined}
      style={styles.slot}
    >
      <View
        style={[
          styles.pill,
          tone === "progress" && styles.percent,
          { backgroundColor: look.fill },
        ]}
      >
        <TideText
          variant='caption'
          style={[styles.text, { color: look.text }]}
          numberOfLines={1}
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
        >
          {text}
        </TideText>
      </View>
    </StateTransition>
  );
}

/**
 * A row's trailing Request button, which turns into the request's pill once
 * one is made: the button fades into the pill as the slot narrows to it.
 */
export function RequestSlot({
  requested,
  children,
}: {
  requested: boolean;
  children: ReactNode;
}) {
  return (
    <StateTransition
      stateKey={requested ? "requested" : "request"}
      resize
      align='end'
      popFrom={popFrom.label}
      style={styles.slot}
    >
      {children}
    </StateTransition>
  );
}

const styles = StyleSheet.create({
  slot: { borderRadius: radii.capsule },
  pill: {
    borderRadius: radii.capsule,
    paddingHorizontal: 9,
    paddingVertical: PILL_PADDING_V,
  },
  // One width for "8%" and "62%", so the bars beside them end together.
  percent: { minWidth: 50, alignItems: "center" },
  text: { fontWeight: "600" },
});
