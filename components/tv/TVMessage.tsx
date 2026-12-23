import type { FC } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import type { TideIconName } from "@/design/components/TideIcon";
import { scaleSize } from "@/utils/scaleSize";
import { TVPill } from "./TVPill";
import { TVText } from "./TVText";

/** A whole page with nothing to show: what is so, in plain words, and at most one way on. */
export const TVMessage: FC<{
  title: string;
  message: string;
  busy?: boolean;
  action?: {
    label: string;
    icon?: TideIconName;
    /** Tried again right now; the button keeps the focus. */
    busy?: boolean;
    /** For a page of its own: with nothing in focus the remote does nothing. */
    hasTVPreferredFocus?: boolean;
    onPress: () => void;
  };
}> = ({ title, message, busy = false, action }) => (
  <View style={styles.page}>
    <TVText variant='title' style={styles.centred}>
      {title}
    </TVText>
    <TVText color='text2' style={styles.centred}>
      {message}
    </TVText>
    <View style={styles.action}>
      {busy ? (
        <ActivityIndicator size='large' color={tide.text2} />
      ) : action ? (
        <TVPill {...action} />
      ) : null}
    </View>
  </View>
);

const styles = StyleSheet.create({
  page: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(16),
    paddingHorizontal: scaleSize(320),
    backgroundColor: tide.bg,
  },
  centred: { textAlign: "center" },
  action: {
    minHeight: scaleSize(72),
    marginTop: scaleSize(20),
    justifyContent: "center",
  },
});
