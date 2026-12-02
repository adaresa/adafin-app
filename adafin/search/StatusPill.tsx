import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide, withAlpha } from "@/adafin/design/colors";
import { TideText } from "@/adafin/design/components/TideText";
import { radii } from "@/adafin/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/adafin/design/type";
import {
  type RequestState,
  type RequestTone,
  requestTone,
} from "./requestStatus";

const LOOK: Record<RequestTone, { fill: string; text: string }> = {
  neutral: { fill: tide.surface2, text: tide.text2 },
  waiting: { fill: withAlpha(tide.waiting, 0.14), text: tide.waiting },
  positive: { fill: withAlpha(tide.positive, 0.15), text: tide.positive },
  danger: { fill: withAlpha(tide.danger, 0.15), text: tide.danger },
};

/** The colour a state's dot and text take (the sheet's status line). */
export const statusColor = (state: RequestState): string =>
  LOOK[requestTone(state)].text;

/**
 * A request's state as a capsule (mockup A, Your requests): Requested in
 * neutral, Approved in amber, Available and Partially available in green,
 * Declined and Failed in red. Tide's tones, not Seerr's chip colours.
 */
export function StatusPill({ state }: { state: RequestState }) {
  const { t } = useTranslation();
  const look = LOOK[requestTone(state)];
  return (
    <View style={[styles.pill, { backgroundColor: look.fill }]}>
      <TideText
        variant='caption'
        style={[styles.text, { color: look.text }]}
        numberOfLines={1}
        maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
      >
        {t(`adafin.search.status.${state}`)}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: radii.capsule,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  text: { fontWeight: "600" },
});
