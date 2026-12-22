import { Ionicons } from "@expo/vector-icons";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetScrollView,
} from "@gorhom/bottom-sheet";
import { useAtomValue } from "jotai";
import {
  type ComponentProps,
  forwardRef,
  useCallback,
  useImperativeHandle,
  useRef,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { SheetModal } from "@/components/common/SheetModal";
import { Text } from "@/components/common/Text";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { storage } from "@/utils/mmkv";

export interface IntroSheetRef {
  present: () => void;
  dismiss: () => void;
}

/** One thing the app does, in one line. */
const Feature = ({
  icon,
  text,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  text: string;
}) => (
  <View className='flex flex-row items-center'>
    <Ionicons name={icon} size={28} color='white' />
    <Text className='shrink ml-4'>{text}</Text>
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
      backgroundStyle={{ backgroundColor: "#171717" }}
      handleIndicatorStyle={{ backgroundColor: "#737373" }}
    >
      <BottomSheetScrollView
        style={{
          paddingLeft: Math.max(16, insets.left),
          paddingRight: Math.max(16, insets.right),
        }}
      >
        <View className={Platform.isTV ? "py-5 space-y-4" : "py-4 space-y-6"}>
          <Text className='text-3xl font-bold text-center'>
            {t("home.intro.welcome")}
          </Text>

          <View className='space-y-5'>
            <Feature icon='play-circle-outline' text={t("home.intro.watch")} />
            {/* The TV has no reader and keeps no downloads. */}
            {!Platform.isTV && canRead && (
              <Feature icon='book-outline' text={t("home.intro.read")} />
            )}
            {!Platform.isTV && (
              <Feature
                icon='cloud-download-outline'
                text={t("home.intro.download")}
              />
            )}
          </View>

          <Button testID='intro-done' onPress={handleDismiss}>
            {t("home.intro.done_button")}
          </Button>

          <View style={{ height: insets.bottom }} />
        </View>
      </BottomSheetScrollView>
    </SheetModal>
  );
});

IntroSheet.displayName = "IntroSheet";
