import type { FC } from "react";
import { StyleSheet, View } from "react-native";
import { scaleSize } from "@/utils/scaleSize";
import { TVText } from "./TVText";

/** Stands where a page's cards would, when there are none. A page with nothing else is a TVMessage. */
export const TVPageNote: FC<{ title: string; message?: string }> = ({
  title,
  message,
}) => (
  <View style={styles.note}>
    <TVText variant='heading' style={styles.centred}>
      {title}
    </TVText>
    {message ? (
      <TVText color='text2' style={styles.centred}>
        {message}
      </TVText>
    ) : null}
  </View>
);

const styles = StyleSheet.create({
  note: {
    alignItems: "center",
    gap: scaleSize(12),
    paddingTop: scaleSize(120),
  },
  centred: { textAlign: "center" },
});
