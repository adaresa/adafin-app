import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { layout } from "../space";
import { Button } from "./Button";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";
import { Wave } from "./Wave";

/** The wave's width in an empty state, and at the end of a feed. */
const EMPTY_WAVE_WIDTH = 72;
const END_WAVE_WIDTH = 54;

export interface EmptyStateProps {
  title: string;
  message?: string;
  /** One way forward: "Browse the library", "Open Downloads". */
  action?: { label: string; onPress: () => void };
  /** Offline: the offline glyph over the wave. */
  offline?: boolean;
}

/**
 * An empty or offline screen (design brief §5.5; mockup's wave): the wave,
 * a serif title, one line, and at most one action. Centred in the space it
 * is given.
 */
export function EmptyState({
  title,
  message,
  action,
  offline,
}: EmptyStateProps) {
  return (
    <View style={styles.empty}>
      {offline ? (
        <TideIcon name='offline' size={26} color={tide.text3} />
      ) : null}
      <Wave width={EMPTY_WAVE_WIDTH} />
      <TideText
        variant='sectionTitle'
        accessibilityRole='header'
        style={styles.title}
      >
        {title}
      </TideText>
      {message ? (
        <TideText variant='bodySmall' color='text2' style={styles.message}>
          {message}
        </TideText>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant='secondary'
          style={styles.action}
        />
      ) : null}
    </View>
  );
}

/** The offline state with its own words and the way to Downloads. */
export function OfflineState({
  onOpenDownloads,
}: {
  onOpenDownloads?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <EmptyState
      offline
      title={t("adafin.design.offline_title")}
      message={t("adafin.design.offline_message")}
      action={
        onOpenDownloads
          ? {
              label: t("adafin.design.open_downloads"),
              onPress: onOpenDownloads,
            }
          : undefined
      }
    />
  );
}

/** The end of a feed: the wave and "You're up to date" (mockup `.wave-end`). */
export function FeedEnd({ label }: { label?: string }) {
  const { t } = useTranslation();
  return (
    <View style={styles.end} accessible accessibilityRole='text'>
      <View style={styles.endWave}>
        <Wave width={END_WAVE_WIDTH} />
      </View>
      <TideText variant='caption' color='text3'>
        {label ?? t("adafin.design.up_to_date")}
      </TideText>
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: layout.screenMargin * 2,
    paddingVertical: 40,
  },
  title: { textAlign: "center", marginTop: 6 },
  message: { textAlign: "center" },
  action: { alignSelf: "center", marginTop: 8 },
  end: {
    alignItems: "center",
    gap: 8,
    paddingTop: 26,
    paddingBottom: 8,
  },
  endWave: { opacity: 0.6 },
});
