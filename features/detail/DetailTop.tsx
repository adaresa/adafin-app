import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { layout } from "@/design/space";

export interface DetailTopProps {
  /** `DetailHero`: the artwork with the title. */
  hero: ReactNode;
  /** `DetailPrimary`: Play, and how far along the title is. */
  primary: ReactNode;
  /** `DetailActions`. */
  actions: ReactNode;
  /** `DetailOverview`. */
  overview: ReactNode;
  /** `Ratings`, without a margin of its own. */
  ratings?: ReactNode;
}

/** The top of a title's page, one part under the other. A browser lays them out over the artwork. */
export function DetailTop({
  hero,
  primary,
  actions,
  overview,
  ratings,
}: DetailTopProps) {
  return (
    <>
      {hero}
      {primary}
      {actions}
      {overview}
      {ratings ? <View style={styles.ratings}>{ratings}</View> : null}
    </>
  );
}

const styles = StyleSheet.create({
  ratings: { paddingHorizontal: layout.screenMargin, paddingTop: 16 },
});
