import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Neutral } from "@/adafin/manhwa/library/styles";
import { Text } from "@/components/common/Text";

/** Apple's smallest comfortable touch target. */
const TARGET = 44;
const BAR_COLOR = "rgba(0,0,0,0.82)";

const styles = StyleSheet.create({
  top: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: BAR_COLOR,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  bottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: BAR_COLOR,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 8,
    paddingTop: 6,
  },
  button: {
    width: TARGET,
    height: TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  titles: { flex: 1, paddingHorizontal: 4 },
  title: { fontSize: 17, fontWeight: "600" },
  subtitle: { fontSize: 13, color: Neutral.n400, marginTop: 1 },
  position: { fontSize: 15, fontVariant: ["tabular-nums"] },
  rail: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    width: 3,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  railFill: { width: 3, backgroundColor: "rgba(255,255,255,0.45)" },
});

const BarButton: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress?: () => void;
}> = ({ icon, label, onPress }) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole='button'
    accessibilityLabel={label}
    accessibilityState={{ disabled: !onPress }}
    hitSlop={4}
    style={({ pressed }) => [styles.button, { opacity: pressed ? 0.5 : 1 }]}
  >
    <Ionicons name={icon} size={26} color={onPress ? "white" : Neutral.n700} />
  </Pressable>
);

interface Props {
  visible: boolean;
  title: string;
  subtitle?: string;
  position: number;
  count: number;
  onBack: () => void;
  /** Undefined at the series' ends, which disables the button. */
  onPrevious?: () => void;
  onNext?: () => void;
  /** The download menu; no button without it (offline, or no chapter list). */
  onDownload?: () => void;
  /** The chapter is on the device: the button shows a check. */
  downloaded?: boolean;
}

/**
 * The reader's bars (app-v1-spec §2.5): back and the chapter's title on top;
 * previous and next chapter and the page position below. While they are
 * hidden, a thin rail on the right edge shows the position; it takes no
 * touches.
 */
export const ReaderChrome: React.FC<Props> = ({
  visible,
  title,
  subtitle,
  position,
  count,
  onBack,
  onPrevious,
  onNext,
  onDownload,
  downloaded,
}) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  if (!visible) {
    const share = count > 0 ? Math.min(1, Math.max(0, position / count)) : 0;
    return (
      <View style={styles.rail} pointerEvents='none'>
        <View style={[styles.railFill, { height: `${share * 100}%` }]} />
      </View>
    );
  }

  return (
    <>
      <View
        style={[
          styles.top,
          {
            paddingTop: insets.top + 4,
            paddingLeft: insets.left + 4,
            paddingRight: insets.right + 4,
          },
        ]}
      >
        <BarButton
          icon='chevron-back'
          label={t("adafin.reader.back")}
          onPress={onBack}
        />
        <View style={styles.titles}>
          <Text
            style={styles.title}
            numberOfLines={1}
            accessibilityRole='header'
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {onDownload ? (
          <BarButton
            icon={downloaded ? "checkmark-circle" : "arrow-down-circle-outline"}
            label={t("adafin.reader.download_options")}
            onPress={onDownload}
          />
        ) : null}
      </View>
      <View
        style={[
          styles.bottom,
          {
            paddingBottom: Math.max(insets.bottom, 8),
            paddingLeft: insets.left + 8,
            paddingRight: insets.right + 8,
          },
        ]}
      >
        <BarButton
          icon='play-skip-back'
          label={t("adafin.reader.previous_chapter")}
          onPress={onPrevious}
        />
        <Text
          style={styles.position}
          accessibilityLabel={t("adafin.reader.page_label", {
            page: position,
            count,
          })}
        >
          {t("adafin.reader.page_position", { page: position, count })}
        </Text>
        <BarButton
          icon='play-skip-forward'
          label={t("adafin.reader.next_chapter")}
          onPress={onNext}
        />
      </View>
    </>
  );
};
