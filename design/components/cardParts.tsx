import type { Href } from "expo-router";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import useRouter from "@/hooks/useAppRouter";
import type { CardModel } from "@/utils/media/cardModel";
import { tide } from "../colors";
import { NewBadge } from "./NewBadge";
import { PressableScale } from "./PressableScale";
import { ProgressBar } from "./ProgressBar";
import { TideIcon } from "./TideIcon";

/** A bar shows only for something started and not finished. */
const showsProgressBar = (card: CardModel): boolean => {
  const fraction = card.progress?.fraction ?? 0;
  return fraction > 0 && fraction < 1;
};

export function BadgeOverlay({ card }: { card: CardModel }) {
  if (card.badges.newCount <= 0 || !card.badges.newLabel) return null;
  return (
    <View style={styles.badge}>
      <NewBadge id={card.id} label={card.badges.newLabel} />
    </View>
  );
}

export function DownloadedOverlay({ card }: { card: CardModel }) {
  if (!card.badges.downloaded) return null;
  return (
    <View style={styles.downloaded}>
      <View style={styles.checkDisc}>
        <TideIcon name='check' size={11} color={tide.bg} />
      </View>
    </View>
  );
}

export function ProgressOverlay({ card }: { card: CardModel }) {
  if (!showsProgressBar(card)) return null;
  return (
    <ProgressBar
      fraction={card.progress?.fraction ?? 0}
      onImage
      style={styles.progress}
    />
  );
}

/** The caller's press, or the card's route; undefined (not a button) without either. */
export const useCardPress = (
  card: CardModel,
  onPress?: (card: CardModel) => void,
): (() => void) | undefined => {
  const router = useRouter();
  if (onPress) return () => onPress(card);
  const route: Href | undefined = card.route;
  if (!route) return undefined;
  return () => router.push(route);
};

/** A button with the card's press, or a plain labelled view without one. */
export function CardShell({
  card,
  width,
  press,
  onLongPress,
  children,
}: {
  card: CardModel;
  width: number;
  press: (() => void) | undefined;
  onLongPress?: (card: CardModel) => void;
  children: ReactNode;
}) {
  if (!press) {
    return (
      <View
        style={{ width }}
        accessible
        accessibilityLabel={card.accessibilityLabel}
      >
        {children}
      </View>
    );
  }
  return (
    <PressableScale
      style={{ width }}
      onPress={press}
      onLongPress={onLongPress ? () => onLongPress(card) : undefined}
      accessibilityRole='button'
      accessibilityLabel={card.accessibilityLabel}
    >
      {children}
    </PressableScale>
  );
}

export function OverlayStack({
  card,
  children,
}: {
  card: CardModel;
  children?: ReactNode;
}) {
  return (
    <>
      <DownloadedOverlay card={card} />
      <BadgeOverlay card={card} />
      <ProgressOverlay card={card} />
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  badge: { position: "absolute", top: 7, right: 7 },
  downloaded: { position: "absolute", top: 7, left: 7 },
  checkDisc: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.text,
    shadowColor: "#000",
    shadowOpacity: 0.6,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  progress: { position: "absolute", left: 8, right: 8, bottom: 8 },
});
