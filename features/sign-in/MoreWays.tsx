import { type PropsWithChildren, useState } from "react";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";

/** The ways in that most people never need, folded away under one quiet line. */
export function MoreWays({
  label,
  children,
}: PropsWithChildren<{ label: string }>) {
  const [open, setOpen] = useState(false);
  return (
    <View>
      <PressableScale
        onPress={() => setOpen(!open)}
        accessibilityRole='button'
        accessibilityState={{ expanded: open }}
        style={styles.line}
      >
        <TideText variant='rowTitle' color='text2'>
          {label}
        </TideText>
        <View style={open ? styles.turned : null}>
          <TideIcon name='chevronDown' size={13} color={tide.text2} />
        </View>
      </PressableScale>
      {open ? <View style={styles.ways}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  line: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: sizes.minTarget + 4,
  },
  turned: { transform: [{ rotate: "180deg" }] },
  ways: { marginTop: 8, gap: 16 },
});
