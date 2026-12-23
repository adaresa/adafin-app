import type { FC, ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { TVText } from "@/components/tv/TVText";
import { tide } from "@/design/colors";
import { useAndroidKeyboardHeight } from "@/hooks/useAndroidKeyboardHeight";
import { scaleSize } from "@/utils/scaleSize";

/** Every page before the app itself: a heading in the middle, and what to do under it. */
export const TVSignInPage: FC<{
  title: string;
  message?: string;
  /** Over the title. */
  mark?: ReactNode;
  /** A form keeps to a column; a row of people or servers has the whole width. */
  wide?: boolean;
  children: ReactNode;
}> = ({ title, message, mark, wide = false, children }) => {
  const keyboardHeight = useAndroidKeyboardHeight();
  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[
        styles.content,
        { paddingBottom: scaleSize(80) + keyboardHeight },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {mark}
      <View style={styles.head}>
        <TVText variant='title' style={styles.centred}>
          {title}
        </TVText>
        {message ? (
          <TVText color='text2' style={styles.centred}>
            {message}
          </TVText>
        ) : null}
      </View>
      <View style={wide ? styles.wide : styles.column}>{children}</View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.bg },
  content: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: scaleSize(48),
    paddingTop: scaleSize(80),
  },
  head: { alignItems: "center", gap: scaleSize(12), maxWidth: scaleSize(1200) },
  centred: { textAlign: "center" },
  column: { width: scaleSize(800), gap: scaleSize(24) },
  wide: { width: "100%" },
});
