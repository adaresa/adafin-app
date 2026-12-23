import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { ProgressBar } from "@/design/components/ProgressBar";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout, sizes } from "@/design/space";

export interface DetailPrimaryProps {
  /** "Resume · S2 E4", "Play", "Start reading"; absent, no button. */
  label?: string;
  icon?: TideIconName;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityHint?: string;
  /** Beside the button: SyncPlay's queue button while in a group. */
  accessory?: ReactNode;
  /** Where Play plays, when not on this phone: "Plays on SHIELD". */
  playsOn?: string;
  /** The progress line under it: "12 of 18 episodes watched". */
  progressLine?: string;
  /** The line's right side: "18 min left", "page 14 of 63". */
  progressSide?: string;
  /** 0–1; absent, no bar. */
  fraction?: number;
  /** Manhwa's release line: "2 new · Chapters 53, 54". */
  release?: string;
  /** A line in place of the button: "This item can't be played". */
  notice?: string;
}

/** The one primary action, where you are in the title and, for manhwa, what came out. */
export function DetailPrimary({
  label,
  icon,
  onPress,
  disabled,
  accessibilityHint,
  accessory,
  playsOn,
  progressLine,
  progressSide,
  fraction,
  release,
  notice,
}: DetailPrimaryProps) {
  const lineText = [progressLine, progressSide].filter(Boolean).join(", ");
  return (
    <View style={styles.block}>
      {label ? (
        <View style={styles.buttonRow}>
          <Button
            label={label}
            icon={icon}
            onPress={onPress}
            disabled={disabled}
            accessibilityHint={accessibilityHint}
            style={styles.button}
          />
          {accessory}
        </View>
      ) : null}
      {label && playsOn ? (
        <View style={styles.release}>
          <HeaderIcon name='cast' size={14} tintColor={tide.accentText} />
          <TideText
            variant='secondary'
            color='accentText'
            style={styles.lineLeft}
          >
            {playsOn}
          </TideText>
        </View>
      ) : null}
      {notice ? (
        <TideText variant='secondary' color='text2' style={styles.notice}>
          {notice}
        </TideText>
      ) : null}
      {progressLine || progressSide ? (
        <View style={styles.progress} accessible accessibilityLabel={lineText}>
          <View style={styles.progressLine}>
            <TideText
              variant='secondary'
              color='text2'
              tabular
              style={styles.lineLeft}
            >
              {progressLine}
            </TideText>
            {progressSide ? (
              <TideText variant='secondary' color='text2' tabular>
                {progressSide}
              </TideText>
            ) : null}
          </View>
          {fraction !== undefined ? (
            <ProgressBar fraction={fraction} style={styles.bar} />
          ) : null}
        </View>
      ) : null}
      {release ? (
        <View style={styles.release}>
          <TideIcon name='sparkle' size={14} color={tide.accentText} />
          <TideText
            variant='secondary'
            color='accentText'
            style={styles.lineLeft}
          >
            {release}
          </TideText>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { paddingHorizontal: layout.screenMargin, paddingTop: 20 },
  buttonRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  button: { flex: 1, minHeight: sizes.buttonHeight },
  notice: { marginTop: 4 },
  progress: { marginTop: 12 },
  progressLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-end",
    flexWrap: "wrap",
    gap: 8,
  },
  lineLeft: { flexShrink: 1 },
  bar: { marginTop: 7 },
  release: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
});
