import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, StyleSheet, View } from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { SheetScrollView } from "@/components/common/SheetContent";
import type { OptionGroup, RadioOption } from "@/components/PlatformDropdown";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { hairline, radii, sizes, space } from "@/design/space";

interface MenuRowProps {
  label: string;
  onPress: () => void;
  /** Smaller lines under the label. */
  details?: string[];
  /** What a submenu is set to, in front of its chevron. */
  value?: string;
  /** Set on a choice: checked or not. Leave out for a command. */
  selected?: boolean;
  /** A choice others can be picked beside. */
  multiple?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  trailing?: ReactNode;
}

/** One line of a menu: flat on the sheet, with a rounded highlight under the finger. */
export function MenuRow({
  label,
  onPress,
  details,
  value,
  selected,
  multiple,
  destructive,
  disabled,
  accessibilityLabel,
  trailing,
}: MenuRowProps) {
  return (
    <View style={styles.rowClip}>
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole={
          selected === undefined ? "button" : multiple ? "checkbox" : "radio"
        }
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: selected, disabled }}
        android_ripple={{ color: tide.outline }}
        style={[styles.row, disabled && styles.disabled]}
      >
        <View style={styles.label}>
          <TideText
            color={destructive ? "danger" : "text"}
            style={selected && styles.selected}
          >
            {label}
          </TideText>
          {details?.map((line) => (
            <TideText
              key={line}
              variant='bodySmall'
              color='text2'
              numberOfLines={1}
            >
              {line}
            </TideText>
          ))}
        </View>
        {value ? (
          <TideText
            variant='bodySmall'
            color='text2'
            numberOfLines={1}
            style={styles.value}
          >
            {value}
          </TideText>
        ) : null}
        {selected ? (
          <TideIcon name='check' size={22} color={tide.accentText} />
        ) : null}
        {trailing}
      </Pressable>
    </View>
  );
}

function ToggleRow({
  label,
  value,
  disabled,
  onToggle,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onToggle: () => void;
}) {
  // The sheet's content is a snapshot, so the switch shows its own state.
  const [on, setOn] = useState(value);
  const toggle = () => {
    setOn(!on);
    onToggle();
  };
  return (
    <View style={styles.rowClip}>
      <Pressable
        onPress={toggle}
        disabled={disabled}
        accessibilityRole='switch'
        accessibilityState={{ checked: on, disabled }}
        android_ripple={{ color: tide.outline }}
        style={[styles.row, disabled && styles.disabled]}
      >
        <TideText style={styles.label}>{label}</TideText>
        <View
          pointerEvents='none'
          importantForAccessibility='no-hide-descendants'
        >
          <SettingSwitch value={on} disabled={disabled} />
        </View>
      </Pressable>
    </View>
  );
}

export const MenuDivider = () => <View style={styles.divider} />;

export const MenuTitle = ({ children }: { children: string }) => (
  <TideText
    variant='sectionTitle'
    accessibilityRole='header'
    style={styles.title}
  >
    {children}
  </TideText>
);

/** A submenu's title, with the way back to the menu it opened from: here, and Android's own. */
export function SubmenuHeader({
  title,
  onBack,
}: {
  title: string;
  onBack: () => void;
}) {
  const { t } = useTranslation();
  const back = useRef(onBack);
  back.current = onBack;
  useEffect(() => {
    // Added after the sheet's own, so it is asked first.
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        back.current();
        return true;
      },
    );
    return () => subscription.remove();
  }, []);
  return (
    <View style={styles.submenuHeader}>
      <Pressable
        onPress={onBack}
        accessibilityRole='button'
        accessibilityLabel={t("common.back")}
        android_ripple={{ color: tide.outline, borderless: true }}
        style={styles.back}
      >
        <TideIcon name='chevronLeft' size={26} />
      </Pressable>
      <TideText
        variant='sectionTitle'
        accessibilityRole='header'
        style={styles.label}
      >
        {title}
      </TideText>
    </View>
  );
}

const radiosOf = (group: OptionGroup) =>
  group.options.filter((option) => option.type === "radio") as RadioOption[];

interface MenuSheetProps {
  title?: string;
  groups: OptionGroup[];
  onOptionSelect?: (value?: any) => void;
  onClose: () => void;
}

/**
 * A dropdown's menu as a sheet, laid out like the iPhone's: a titled group of
 * choices is one row that says what is chosen and opens the choices. A menu of
 * nothing but one group shows its choices at once.
 */
export function MenuSheet({
  title,
  groups: allGroups,
  onOptionSelect,
  onClose,
}: MenuSheetProps) {
  const [submenu, setSubmenu] = useState<number | null>(null);
  const groups = allGroups.filter((group) => group.options.length > 0);
  const opened = submenu === null ? undefined : groups[submenu];

  const choices = (group: OptionGroup) =>
    radiosOf(group).map((option, index) => (
      <MenuRow
        key={`radio-${index}`}
        label={option.label}
        selected={option.selected}
        disabled={option.disabled}
        onPress={() => {
          option.onPress();
          onOptionSelect?.(option.value);
          onClose();
        }}
      />
    ));

  if (opened) {
    return (
      <SheetScrollView key={`submenu-${submenu}`}>
        <SubmenuHeader
          title={opened.title ?? ""}
          onBack={() => setSubmenu(null)}
        />
        {choices(opened)}
      </SheetScrollView>
    );
  }

  const heading = title ?? (groups.length === 1 ? groups[0].title : undefined);

  return (
    <SheetScrollView key='menu'>
      {heading ? <MenuTitle>{heading}</MenuTitle> : null}
      {groups.map((group, groupIndex) => {
        const radios = radiosOf(group);
        const isSubmenu =
          Boolean(group.title) && radios.length > 0 && groups.length > 1;
        const chosen = radios.find((option) => option.selected)?.label;
        // Submenus are one list; anything else is set apart from its neighbour.
        const previous = groups[groupIndex - 1];
        const divided =
          previous && !(group.title && previous.title && isSubmenu);
        return (
          <View key={`group-${groupIndex}`}>
            {divided ? <MenuDivider /> : null}
            {isSubmenu ? (
              <MenuRow
                label={group.title ?? ""}
                value={chosen}
                accessibilityLabel={
                  chosen ? `${group.title}: ${chosen}` : group.title
                }
                onPress={() => setSubmenu(groupIndex)}
                trailing={
                  <TideIcon name='chevronRight' size={20} color={tide.text3} />
                }
              />
            ) : (
              choices(group)
            )}
            {group.options.map((option, index) => {
              if (option.type === "toggle") {
                return (
                  <ToggleRow
                    key={`toggle-${index}`}
                    label={option.label}
                    value={option.value}
                    disabled={option.disabled}
                    onToggle={() => {
                      option.onToggle();
                      onOptionSelect?.(option.value);
                    }}
                  />
                );
              }
              if (option.type === "action") {
                return (
                  <MenuRow
                    key={`action-${index}`}
                    label={option.label}
                    disabled={option.disabled}
                    onPress={() => {
                      option.onPress();
                      onClose();
                    }}
                  />
                );
              }
              return null;
            })}
          </View>
        );
      })}
    </SheetScrollView>
  );
}

const styles = StyleSheet.create({
  title: { paddingHorizontal: space.xs, paddingBottom: space.m },
  submenuHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: space.m,
  },
  back: {
    width: sizes.minTarget,
    height: sizes.minTarget,
    marginVertical: -space.s,
    marginLeft: -space.s,
    alignItems: "center",
    justifyContent: "center",
  },
  // The ripple is square: the clip rounds it.
  rowClip: {
    marginHorizontal: -space.s,
    borderRadius: radii.group,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.m,
    minHeight: 50,
    paddingHorizontal: space.m,
    paddingVertical: space.m,
  },
  disabled: { opacity: 0.45 },
  label: { flex: 1 },
  selected: { fontWeight: "600" },
  value: { flexShrink: 1, maxWidth: "55%", textAlign: "right" },
  divider: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginHorizontal: space.xs,
    marginVertical: space.s,
  },
});
