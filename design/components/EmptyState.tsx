import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { tide } from "../colors";
import { layout } from "../space";
import { Button } from "./Button";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";
import { LiveWave } from "./Wave";

const EMPTY_WAVE_WIDTH = 72;
const END_WAVE_WIDTH = 54;

export interface EmptyStateProps {
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
  offline?: boolean;
  /** Its wave swells slowly while true (`LiveWave`'s `drift`). */
  drift?: boolean;
}

export function EmptyState({
  title,
  message,
  action,
  offline,
  drift,
}: EmptyStateProps) {
  return (
    <View style={styles.empty}>
      {offline ? (
        <TideIcon name='offline' size={26} color={tide.text3} />
      ) : null}
      <LiveWave width={EMPTY_WAVE_WIDTH} drawIn drift={drift} />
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

export function FeedEnd({
  label,
  action,
  endGap,
}: {
  /** What ended, where that is worth saying. */
  label?: string;
  /** The way on from here. */
  action?: { label: string; onPress: () => void };
  /** The page's distance from its end (`useTabRootScroll`): the wave reacts to reaching it. */
  endGap?: SharedValue<number>;
}) {
  return (
    <View style={styles.end}>
      <View
        style={styles.endWave}
        accessibilityElementsHidden
        importantForAccessibility='no-hide-descendants'
      >
        <LiveWave width={END_WAVE_WIDTH} endGap={endGap} />
      </View>
      {label ? (
        <TideText variant='caption' color='text3'>
          {label}
        </TideText>
      ) : null}
      {action ? (
        <Button
          variant='secondary'
          label={action.label}
          onPress={action.onPress}
          style={styles.endAction}
        />
      ) : null}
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
  endAction: { alignSelf: "center" },
});
