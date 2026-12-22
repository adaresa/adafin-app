import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  BottomSheetModal,
} from "@gorhom/bottom-sheet";
import { useCallback, useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Platform, StyleSheet, View } from "react-native";
import { SheetView } from "@/components/common/SheetContent";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { Chip } from "@/design/components/Chip";
import { SheetHeader } from "@/design/components/SheetHeader";
import { TideText } from "@/design/components/TideText";
import { useTideHaptic } from "@/design/haptics";
import { layout } from "@/design/space";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import {
  filtered,
  LANGUAGES,
  NO_FILTERS,
  PERIODS,
  type TitleFilters,
} from "./titleQuery";

export interface FilterSheetProps {
  open: boolean;
  onClose: () => void;
  filters: TitleFilters;
  onChange: (filters: TitleFilters) => void;
}

/** What narrows a page of titles; the page behind follows each tap. */
export function FilterSheet({ open, onClose, ...choices }: FilterSheetProps) {
  const ref = useRef<BottomSheetModal>(null);
  const onDismiss = useSheetOpenState(ref, open);

  // Android's back closes the sheet before it leaves the page.
  useEffect(() => {
    if (Platform.OS !== "android" || !open) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onClose();
        return true;
      },
    );
    return () => subscription.remove();
  }, [open, onClose]);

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

  return (
    <BottomSheetModal
      // VoiceOver reads the sheet as one element otherwise, its rows out of reach.
      accessible={false}
      ref={ref}
      enableDynamicSizing
      enablePanDownToClose
      onDismiss={() => {
        onDismiss();
        onClose();
      }}
      backdropComponent={renderBackdrop}
      backgroundStyle={{ backgroundColor: tide.sheet }}
      handleIndicatorStyle={{ backgroundColor: tide.text3 }}
      stackBehavior='push'
    >
      <SheetView style={styles.sheet}>
        <FilterChoices {...choices} onClose={onClose} />
      </SheetView>
    </BottomSheetModal>
  );
}

export function FilterChoices({
  filters,
  onChange,
  onClose,
}: Omit<FilterSheetProps, "open">) {
  const { t } = useTranslation();
  return (
    <>
      <SheetHeader title={t("adafin.search.filter.title")} onClose={onClose} />
      <View style={styles.groups}>
        <Choices
          title={t("adafin.search.filter.period_title")}
          values={PERIODS}
          selected={filters.period}
          label={(value) => t(`adafin.search.filter.period.${value}`)}
          onSelect={(period) => onChange({ ...filters, period })}
        />
        <Choices
          title={t("adafin.search.filter.language_title")}
          values={LANGUAGES}
          selected={filters.language}
          label={(value) => t(`adafin.search.filter.language.${value}`)}
          onSelect={(language) => onChange({ ...filters, language })}
        />
        {/* Kept in place, so the first choice does not grow the sheet. */}
        <Button
          variant='quiet'
          label={t("adafin.search.filter.clear")}
          onPress={() => onChange(NO_FILTERS)}
          disabled={!filtered(filters)}
        />
      </View>
    </>
  );
}

function Choices<T extends string>({
  title,
  values,
  selected,
  label,
  onSelect,
}: {
  title: string;
  values: readonly T[];
  selected: T;
  label: (value: T) => string;
  onSelect: (value: T) => void;
}) {
  const selectHaptic = useTideHaptic("select");
  return (
    <View style={styles.group}>
      <TideText variant='eyebrow' color='text3' accessibilityRole='header'>
        {title}
      </TideText>
      <View style={styles.chips}>
        {values.map((value) => (
          <Chip
            key={value}
            label={label(value)}
            selected={value === selected}
            onPress={() => {
              if (value === selected) return;
              selectHaptic();
              onSelect(value);
            }}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // The header brings its own margins.
  sheet: { paddingTop: 0, paddingLeft: 0, paddingRight: 0 },
  groups: { paddingHorizontal: layout.screenMargin, paddingTop: 8, gap: 24 },
  group: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
