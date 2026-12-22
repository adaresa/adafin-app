import { type ReactNode, useEffect, useState } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { tide } from "@/design/colors";
import { AdafinMark } from "@/design/components/AdafinMark";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { PRESS_SCALE_SMALL } from "@/design/motion";
import { layout, sizes } from "@/design/space";
import { Sea } from "./Sea";

/** The form's width on a tablet. */
const MAX_WIDTH = 440;
const MARK_SIZE = 64;
/** Up to this height the keyboard would cover the button of a full page. */
const SHORT_SCREEN = 900;
/** The mark fills 88% of its square: this lines its left edge up with the title. */
const MARK_INSET = -4;

/** Typing on a short screen, where only the form fits above the keyboard. */
function useTypingOnShortScreen() {
  const { height } = useWindowDimensions();
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const [show, hide] =
      Platform.OS === "ios"
        ? (["keyboardWillShow", "keyboardWillHide"] as const)
        : (["keyboardDidShow", "keyboardDidHide"] as const);
    const shown = Keyboard.addListener(show, () => setTyping(true));
    const hidden = Keyboard.addListener(hide, () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return typing && height < SHORT_SCREEN;
}

interface SignInPageProps {
  title: string;
  subtitle?: string;
  /** Goes one step back; there is no button without it. */
  onBack?: () => void;
  backLabel?: string;
  /** Mark, title and subtitle in the middle, over a row of people. */
  centered?: boolean;
  children: ReactNode;
}

/** The frame of every step of signing in: the mark, a serif title and the sea. */
export function SignInPage({
  title,
  subtitle,
  onBack,
  backLabel,
  centered = false,
  children,
}: SignInPageProps) {
  const insets = useSafeAreaInsets();
  // Behind the PIN sheet the people stay where they are.
  const compact = useTypingOnShortScreen() && !centered;
  return (
    <View style={styles.screen}>
      <Sea />
      {/* Android draws edge to edge, so the keyboard covers the page there too. */}
      <KeyboardAvoidingView behavior='padding' style={styles.fill}>
        <ScrollView
          keyboardShouldPersistTaps='handled'
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            {
              paddingTop: insets.top + (compact ? 6 : sizes.minTarget + 12),
              paddingBottom: insets.bottom + 24,
              paddingLeft: insets.left + layout.screenMargin,
              paddingRight: insets.right + layout.screenMargin,
            },
          ]}
        >
          {/* A little above the middle; the keyboard squeezes both out. */}
          {compact ? null : <View style={styles.above} />}
          <View style={styles.column}>
            <View
              style={[
                centered && styles.centered,
                // Beside the back button instead of under it.
                compact && onBack ? styles.besideBack : null,
              ]}
            >
              {compact ? null : (
                <View style={centered ? null : styles.mark}>
                  <AdafinMark size={MARK_SIZE} />
                </View>
              )}
              <TideText
                variant='largeTitle'
                style={[
                  !compact && styles.title,
                  centered && styles.centeredText,
                ]}
                accessibilityRole='header'
              >
                {title}
              </TideText>
              {subtitle ? (
                <TideText
                  variant='bodySmall'
                  color='text2'
                  style={[styles.subtitle, centered && styles.centeredText]}
                >
                  {subtitle}
                </TideText>
              ) : null}
            </View>
            <View style={compact ? styles.bodyCompact : styles.body}>
              {children}
            </View>
          </View>
          <View style={styles.below} />
        </ScrollView>
      </KeyboardAvoidingView>
      {onBack ? (
        <PressableScale
          onPress={onBack}
          scale={PRESS_SCALE_SMALL}
          style={[
            styles.back,
            {
              top: insets.top + 4,
              left: insets.left + layout.screenMargin - 4,
            },
          ]}
          accessibilityRole='button'
          accessibilityLabel={backLabel}
          testID='sign-in-back'
        >
          <TideIcon name='back' size={18} />
        </PressableScale>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: tide.bg },
  fill: { flex: 1 },
  content: { flexGrow: 1 },
  above: { flexGrow: 1 },
  below: { flexGrow: 2 },
  column: { width: "100%", maxWidth: MAX_WIDTH, alignSelf: "center" },
  centered: { alignItems: "center" },
  centeredText: { textAlign: "center" },
  mark: { marginLeft: MARK_INSET },
  title: { marginTop: 16 },
  subtitle: { marginTop: 6 },
  body: { marginTop: 28 },
  bodyCompact: { marginTop: 16 },
  besideBack: { paddingLeft: sizes.minTarget + 8 },
  back: {
    position: "absolute",
    width: sizes.minTarget,
    height: sizes.minTarget,
    borderRadius: sizes.minTarget / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: tide.surface2,
  },
});
