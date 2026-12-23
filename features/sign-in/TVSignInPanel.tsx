import { type ComponentProps, type FC, useEffect } from "react";
import { Keyboard, StyleSheet, View } from "react-native";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { useTVBackPress } from "@/hooks/useTVBackPress";

/** A side panel over the sign-in pages, which have no routes to open one in. */
export const TVSignInPanel: FC<
  ComponentProps<typeof TVSidePanel> & { onBack: () => void }
> = ({ onBack, ...panel }) => {
  // One left open by the form under it would only cover the panel.
  useEffect(() => Keyboard.dismiss(), []);

  useTVBackPress(() => {
    onBack();
    return true;
  }, [onBack]);

  return (
    <View style={styles.over}>
      <TVSidePanel {...panel} />
    </View>
  );
};

const styles = StyleSheet.create({
  over: { ...StyleSheet.absoluteFill, zIndex: 1 },
});
