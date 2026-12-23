import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { CardImage } from "@/design/components/CardImage";
import { PressableScale } from "@/design/components/PressableScale";
import { StateTransition } from "@/design/components/StateTransition";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL, popFrom } from "@/design/motion";
import { elevation, radii, sizes } from "@/design/space";
import { FIXED_SHAPE_MAX_FONT_SCALE } from "@/design/type";
import type { CardImage as CardImageModel } from "@/utils/media/cardModel";
import { STATUS_PILL_HEIGHT } from "./StatusPill";

const POSTER_WIDTH = 104;
/** The close button's drawn circle; its target is 44 pt. */
const CLOSE_SIZE = 30;

export interface RequestSheetHeaderProps {
  image: CardImageModel;
  title: string;
  /** Under the title: "Movie · 2024 · 1 h 52 min". */
  meta?: string;
  kindIcon: TideIconName;
  /** Undefined until the server answers; null for a title nobody asked for. */
  status: ReactNode | null | undefined;
  /** Read out when the state changes: where the request was just sent from here. */
  announce?: string;
  onClose: () => void;
}

/** A title in a request sheet: its poster, where it stands, its name and facts. */
export function RequestSheetHeader({
  image,
  title,
  meta,
  kindIcon,
  status,
  announce,
  onClose,
}: RequestSheetHeaderProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.header}>
      <View style={[styles.poster, elevation.overlap]}>
        <CardImage image={image} placeholder={title} />
      </View>
      <View style={styles.text}>
        {status === undefined ? (
          <View style={styles.status} />
        ) : (
          <StateTransition
            stateKey={status === null ? "none" : "status"}
            resize
            popFrom={popFrom.label}
            announce={announce}
            style={styles.status}
          >
            {status ?? (
              <View style={styles.eyebrow}>
                <TideIcon
                  name={kindIcon}
                  size={sizes.inlineIcon}
                  color={tide.text2}
                />
                <TideText variant='eyebrow' color='text2'>
                  {t("adafin.search.not_in_library")}
                </TideText>
              </View>
            )}
          </StateTransition>
        )}
        <TideText
          variant='detailTitle'
          // Larger, a word like "Inception" breaks beside the poster.
          maxFontSizeMultiplier={FIXED_SHAPE_MAX_FONT_SCALE}
          style={styles.title}
          accessibilityRole='header'
        >
          {title}
        </TideText>
        {meta ? (
          <TideText variant='secondary' color='text2' tabular>
            {meta}
          </TideText>
        ) : null}
      </View>
      <PressableScale
        onPress={onClose}
        scale={PRESS_SCALE_SMALL}
        accessibilityRole='button'
        accessibilityLabel={t("adafin.design.close")}
        style={styles.closeTarget}
      >
        <View style={styles.close}>
          <TideIcon name='close' size={14} color={tide.text2} />
        </View>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "flex-start", gap: 16 },
  poster: { width: POSTER_WIDTH, borderRadius: radii.image },
  text: { flex: 1, minWidth: 0, paddingTop: 4 },
  // As tall as the pill, so neither state nor the wait for one moves the title.
  status: {
    minHeight: STATUS_PILL_HEIGHT,
    alignSelf: "flex-start",
    justifyContent: "center",
    borderRadius: radii.capsule,
  },
  eyebrow: { flexDirection: "row", alignItems: "center", gap: 5 },
  title: { marginTop: 8, marginBottom: 6 },
  closeTarget: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    alignItems: "flex-end",
    marginLeft: -16,
  },
  close: {
    width: CLOSE_SIZE,
    height: CLOSE_SIZE,
    borderRadius: CLOSE_SIZE / 2,
    backgroundColor: tide.surface2,
    alignItems: "center",
    justifyContent: "center",
  },
});
