import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { useAtomValue } from "jotai";
import { forwardRef, useCallback, useImperativeHandle, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button as TVButton } from "@/components/Button";
import { SheetModal } from "@/components/common/SheetModal";
import { tide } from "@/design/colors";
import { AdafinMark } from "@/design/components/AdafinMark";
import { Button } from "@/design/components/Button";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { storage } from "@/utils/mmkv";

export interface IntroSheetRef {
  present: () => void;
  dismiss: () => void;
}

/** One thing the app does, in one line. */
const Feature = ({ icon, text }: { icon: TideIconName; text: string }) => (
  <View style={styles.feature}>
    <View style={styles.glyph}>
      <TideIcon name={icon} size={24} color={tide.accentText} />
    </View>
    <TideText style={styles.featureText}>{text}</TideText>
  </View>
);

export const IntroSheet = forwardRef<IntroSheetRef>((_, ref) => {
  const bottomSheetRef = useRef<BottomSheetModal>(null);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const canRead = useAtomValue(manhwaTabVisibleAtom);

  useImperativeHandle(ref, () => ({
    present: () => {
      storage.set("hasShownIntro", true);
      bottomSheetRef.current?.present();
    },
    dismiss: () => {
      bottomSheetRef.current?.dismiss();
    },
  }));

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
  );

  const handleDismiss = useCallback(() => {
    bottomSheetRef.current?.dismiss();
  }, []);

  // iOS groups the sheet by default, hiding its controls from the accessibility tree.
  return (
    <SheetModal
      ref={bottomSheetRef}
      accessible={Platform.OS === "ios" && !Platform.isTV ? false : undefined}
      enableDynamicSizing
      backdropComponent={renderBackdrop}
      backgroundStyle={styles.sheet}
      handleIndicatorStyle={styles.handle}
    >
      <BottomSheetScrollView
        style={{
          paddingLeft: insets.left + layout.screenMargin,
          paddingRight: insets.right + layout.screenMargin,
        }}
      >
        <View style={styles.page}>
          <AdafinMark size={56} />
          <TideText
            variant='largeTitle'
            style={styles.title}
            accessibilityRole='header'
          >
            {t("home.intro.welcome")}
          </TideText>

          <View style={styles.features}>
            <Feature icon='playback' text={t("home.intro.watch")} />
            {/* The TV has no reader and keeps no downloads. */}
            {!Platform.isTV && canRead && (
              <Feature icon='manhwa' text={t("home.intro.read")} />
            )}
            {!Platform.isTV && (
              <Feature icon='download' text={t("home.intro.download")} />
            )}
          </View>

          {Platform.isTV ? (
            // The remote's focus needs the TV's own button.
            <TVButton testID='intro-done' onPress={handleDismiss}>
              {t("home.intro.done_button")}
            </TVButton>
          ) : (
            <Button
              testID='intro-done'
              label={t("home.intro.done_button")}
              onPress={handleDismiss}
            />
          )}

          <View style={{ height: insets.bottom + 16 }} />
        </View>
      </BottomSheetScrollView>
    </SheetModal>
  );
});

IntroSheet.displayName = "IntroSheet";

const styles = StyleSheet.create({
  sheet: { backgroundColor: tide.sheet },
  handle: { backgroundColor: tide.text3 },
  page: { paddingTop: 20 },
  title: { marginTop: 16 },
  features: { gap: 20, marginTop: 28, marginBottom: 32 },
  feature: { flexDirection: "row", alignItems: "center", gap: 16 },
  // One width, so the lines start at the same place whatever the glyph.
  glyph: { width: 28, alignItems: "center" },
  featureText: { flex: 1 },
});
