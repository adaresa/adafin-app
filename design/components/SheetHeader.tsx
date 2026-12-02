import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View } from "react-native";
import { tide } from "../colors";
import { layout, sizes } from "../space";
import { TideIcon } from "./TideIcon";
import { TideText } from "./TideText";

/** The close button's drawn circle; its target is still 44 pt. */
const CLOSE_SIZE = 30;

export interface SheetHeaderProps {
  title?: string;
  /** A mono eyebrow over the title: "Not in your library". */
  eyebrow?: string;
  onClose?: () => void;
  /**
   * Draw a grabber. System sheets (form sheets, detents) draw their own;
   * only a sheet drawn by the app needs this.
   */
  grabber?: boolean;
}

/**
 * The top of a sheet (mockup request and account sheets): an optional
 * grabber, then the eyebrow and New York title on the left and a round close
 * button on the right.
 */
export function SheetHeader({
  title,
  eyebrow,
  onClose,
  grabber,
}: SheetHeaderProps) {
  const { t } = useTranslation();
  return (
    <View>
      {grabber ? <View style={styles.grabber} /> : null}
      <View style={styles.row}>
        <View style={styles.titles} accessible accessibilityRole='header'>
          {eyebrow ? (
            <TideText variant='eyebrow' color='text3'>
              {eyebrow}
            </TideText>
          ) : null}
          {title ? (
            <TideText
              variant='sectionTitle'
              style={eyebrow ? styles.titleUnderEyebrow : undefined}
            >
              {title}
            </TideText>
          ) : null}
        </View>
        {onClose ? (
          <Pressable
            onPress={onClose}
            style={styles.closeTarget}
            accessibilityRole='button'
            accessibilityLabel={t("adafin.design.close")}
          >
            {({ pressed }) => (
              <View style={[styles.close, pressed && styles.pressed]}>
                <TideIcon name='close' size={14} color={tide.text2} />
              </View>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grabber: {
    alignSelf: "center",
    width: 36,
    height: 5,
    borderRadius: 3,
    marginTop: 7,
    backgroundColor: "rgba(255, 255, 255, 0.3)",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: layout.screenMargin,
    paddingRight: layout.screenMargin - (sizes.minTarget - CLOSE_SIZE) / 2,
    paddingTop: 12,
    paddingBottom: 8,
    minHeight: sizes.minTarget + 20,
  },
  titles: { flex: 1 },
  titleUnderEyebrow: { marginTop: 6 },
  closeTarget: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
  pressed: { opacity: 0.6 },
});
