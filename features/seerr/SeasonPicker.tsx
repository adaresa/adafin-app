import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { popFrom } from "@/design/motion";
import { hairline, radii } from "@/design/space";
import type { RequestState } from "@/features/search/requestStatus";
import { StatusPill } from "@/features/search/StatusPill";
import type { SeasonBadge, SeasonRow } from "@/features/seerr/seasons";

/** A season's standing in the words and tones of every other request. */
export const SEASON_STATE: Partial<Record<SeasonBadge, RequestState>> = {
  available: "available",
  partially_available: "partial",
  requested: "approved",
  pending: "requested",
};

const CHECK_SIZE = 24;
const ROW_PADDING = 14;

export interface SeasonPickerProps {
  rows: SeasonRow[];
  selected: number[];
  /** False on a server that only takes whole series. */
  choosable?: boolean;
  /** False once the quota is used up: only a chosen season can still change. */
  roomForOneMore?: boolean;
  /** Seasons on their way: their badge says so. */
  downloading?: readonly number[];
  onToggle: (seasonNumber: number) => void;
}

/** The seasons to request, those already asked for with where they stand. */
export function SeasonPicker({
  rows,
  selected,
  choosable = true,
  roomForOneMore = true,
  downloading = [],
  onToggle,
}: SeasonPickerProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.list}>
      {rows.map((row, index) => {
        const on = !row.locked && selected.includes(row.seasonNumber);
        const blocked = !row.locked && !on && !roomForOneMore;
        const disabled = !choosable || row.locked || blocked;
        const state = row.badge ? SEASON_STATE[row.badge] : undefined;
        const arriving =
          state !== undefined &&
          state !== "available" &&
          downloading.includes(row.seasonNumber);
        const status = arriving
          ? t("adafin.search.downloading")
          : state && t(`adafin.search.status.${state}`);
        const name =
          row.seasonNumber === 0
            ? t("seerr.specials")
            : t("seerr.season_number", { season_number: row.seasonNumber });
        const episodes = t("seerr.number_episodes", {
          count: row.episodeCount,
        });
        return (
          <View key={row.seasonNumber}>
            {index > 0 ? <View style={styles.separator} /> : null}
            <PressableScale
              onPress={() => onToggle(row.seasonNumber)}
              disabled={disabled}
              highlight={tide.surface2}
              style={styles.row}
              accessibilityRole='checkbox'
              accessibilityState={{ checked: on, disabled }}
              // The status too: a label replaces what the row says.
              accessibilityLabel={[
                name,
                episodes,
                row.locked ? status : undefined,
              ]
                .filter(Boolean)
                .join(", ")}
            >
              <View style={[styles.text, blocked && styles.dim]}>
                <TideText variant='rowTitle'>{name}</TideText>
                <TideText variant='caption' color='text2' tabular>
                  {episodes}
                </TideText>
              </View>
              {row.locked ? (
                state ? (
                  <StatusPill
                    state={state}
                    label={status}
                    tone={arriving ? "progress" : undefined}
                  />
                ) : null
              ) : (
                <Check on={on} dim={disabled && !on} />
              )}
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}

function Check({ on, dim }: { on: boolean; dim: boolean }) {
  return (
    <StateTransition stateKey={on ? "on" : "off"} popFrom={popFrom.glyph}>
      <View
        style={[
          styles.check,
          on ? styles.checkOn : styles.checkOff,
          dim && styles.dim,
        ]}
      >
        {on ? <TideIcon name='check' size={13} color={tide.onAccent} /> : null}
      </View>
    </StateTransition>
  );
}

const styles = StyleSheet.create({
  list: {
    backgroundColor: tide.surface,
    borderRadius: radii.group,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: ROW_PADDING,
    paddingVertical: 10,
    minHeight: 54,
  },
  text: { flex: 1, gap: 1 },
  separator: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: ROW_PADDING,
  },
  check: {
    width: CHECK_SIZE,
    height: CHECK_SIZE,
    borderRadius: CHECK_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: tide.accent },
  checkOff: { borderWidth: 1.5, borderColor: tide.text3 },
  dim: { opacity: 0.4 },
});
