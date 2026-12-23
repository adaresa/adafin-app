import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { TVKey } from "@/components/tv/TVKey";
import { TVOptionList } from "@/components/tv/TVOptionList";
import { TVSidePanel } from "@/components/tv/TVSidePanel";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import type {
  TVLibrarySheetGroup,
  TVLibrarySheetState,
} from "@/utils/atoms/tvLibrarySheet";
import { scaleSize } from "@/utils/scaleSize";

const RESET = "reset";

interface Props {
  sheet: NonNullable<TVLibrarySheetState>;
  onClose: () => void;
}

/** A library's sort, its filters or its letters. With one group it opens straight on the options. */
export const TVLibrarySheet: React.FC<Props> = ({ sheet, onClose }) => {
  const { t } = useTranslation();
  const only = sheet.groups.length === 1 ? sheet.groups[0] : undefined;
  const [openKey, setOpenKey] = useState(only?.key ?? null);
  /** The group gone back from, where its list starts again. */
  const lastOpened = useRef(0);
  const group = sheet.groups.find(({ key }) => key === openKey);

  const back = () => {
    if (group && !only) setOpenKey(null);
    else onClose();
  };
  // Registered again as a group opens, so it is asked before the route, which would close the panel.
  useTVBackPress(() => {
    back();
    return true;
  }, [group, only, onClose]);

  const select = (from: TVLibrarySheetGroup, value: string) => {
    // Applied while the panel is up: a page re-rendering after the focus returns takes it along.
    from.onSelect(value);
    if (!from.multi) back();
  };

  const open = (value: string) => {
    if (value === RESET) {
      // The row goes away with the filters, so the panel does too.
      sheet.onReset?.();
      onClose();
      return;
    }
    lastOpened.current = sheet.groups.findIndex(({ key }) => key === value);
    setOpenKey(value);
  };

  if (group?.compact)
    return (
      <TVSidePanel title={sheet.title}>
        <View style={styles.keys}>
          {group.options.map(({ label, value, selected }, index) => (
            <TVKey
              key={value}
              label={label}
              chosen={selected}
              hasTVPreferredFocus={
                selected ||
                (index === 0 && !group.options.some((it) => it.selected))
              }
              onPress={() => select(group, value)}
            />
          ))}
        </View>
      </TVSidePanel>
    );

  if (group)
    return (
      <TVSidePanel
        title={group.label}
        subtitle={only ? undefined : sheet.title}
      >
        <TVOptionList
          key={group.key}
          options={group.options}
          startAt={group.startAt}
          onPick={({ value }) => select(group, value)}
        />
      </TVSidePanel>
    );

  return (
    <TVSidePanel title={sheet.title}>
      <TVOptionList
        startAt={lastOpened.current}
        options={[
          ...sheet.groups.map(({ key, label, summary }) => ({
            label,
            detail: summary,
            value: key,
            selected: false,
            leads: true,
          })),
          ...(sheet.onReset
            ? [
                {
                  label: t("library.filters.reset"),
                  icon: "restart" as const,
                  value: RESET,
                  selected: false,
                },
              ]
            : []),
        ]}
        onPick={({ value }) => open(value)}
      />
    </TVSidePanel>
  );
};

const styles = StyleSheet.create({
  keys: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: scaleSize(16),
    paddingHorizontal: scaleSize(56),
  },
});
