import {
  isValidElement,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import {
  Platform,
  Pressable,
  type PressableProps,
  StyleSheet,
  type SwitchProps,
  View,
  type ViewProps,
} from "react-native";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";

interface Props extends ViewProps {
  title?: string | null | undefined;
  subtitle?: string | null | undefined;
  subtitleColor?: "default" | "red";
  value?: string | null | undefined;
  children?: ReactNode;
  iconAfter?: ReactNode;
  icon?: TideIconName;
  showArrow?: boolean;
  /** `accent` is a row that does something here; `red` one that removes something. */
  textColor?: "default" | "accent" | "red";
  onPress?: () => void;
  disabled?: boolean;
  disabledByAdmin?: boolean;
}

const TITLE_COLOR = {
  default: "text",
  accent: "accentText",
  red: "danger",
} as const;

/** Android's settings flip a switch from anywhere on its row; an iPhone's only from the switch. */
const rowSwitch = (children: ReactNode): SwitchProps | undefined =>
  Platform.OS === "android" &&
  !Platform.isTV &&
  isValidElement(children) &&
  children.type === SettingSwitch
    ? (children as ReactElement<SwitchProps>).props
    : undefined;

export const ListItem: React.FC<PropsWithChildren<Props>> = ({
  title,
  subtitle,
  subtitleColor,
  value,
  iconAfter,
  children,
  showArrow = false,
  icon,
  textColor = "default",
  onPress,
  disabled = false,
  disabledByAdmin = false,
  style,
  ...viewProps
}) => {
  const { t } = useTranslation();
  const hint = disabledByAdmin
    ? t("home.settings.disabled_by_admin")
    : subtitle;
  const isDisabled = disabled || disabledByAdmin;
  const look = [styles.row, isDisabled && styles.disabled, style];

  const content = (
    <>
      {icon ? (
        <View style={styles.icon}>
          <TideIcon
            name={icon}
            size={20}
            color={textColor === "red" ? tide.danger : tide.text2}
          />
        </View>
      ) : null}
      {/* The label shrinks only if it alone overflows; the value column takes the rest. */}
      <View style={styles.label}>
        <TideText color={TITLE_COLOR[textColor]} style={styles.title}>
          {title}
        </TideText>
        {hint ? (
          <TideText
            variant='caption'
            color={
              subtitleColor === "red" && !disabledByAdmin ? "danger" : "text2"
            }
            style={styles.hint}
          >
            {hint}
          </TideText>
        ) : null}
      </View>
      {value ? (
        // Diagnostics (build string, token, URL) are only useful in full: wrap, the row grows to fit.
        <View style={styles.value}>
          <TideText selectable color='text2' style={styles.valueText}>
            {value}
          </TideText>
        </View>
      ) : null}
      {/* Capped so a control sized to its content (a URL field) can't squeeze the label to single letters. */}
      {children ? <View style={styles.control}>{children}</View> : null}
      {showArrow ? (
        <View style={children ? styles.arrowAfterControl : styles.arrow}>
          <TideIcon name='chevronRight' size={14} color={tide.text3} />
        </View>
      ) : null}
      {iconAfter}
    </>
  );

  const toggle = onPress ? undefined : rowSwitch(children);
  if (toggle) {
    return (
      <Pressable
        {...(viewProps as PressableProps)}
        // A screen reader finds the switch itself.
        accessible={false}
        disabled={isDisabled || Boolean(toggle.disabled)}
        onPress={() => void toggle.onValueChange?.(!toggle.value)}
        style={look}
      >
        {content}
      </Pressable>
    );
  }
  if (!onPress) {
    return (
      <View style={look} {...viewProps}>
        {content}
      </View>
    );
  }
  return (
    <PressableScale
      disabled={isDisabled}
      onPress={onPress}
      highlight={tide.surface2}
      accessibilityRole='button'
      accessibilityState={{ disabled: isDisabled }}
      // The same props on another view: only their event types differ.
      {...(viewProps as PressableProps)}
      style={look}
    >
      {content}
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: sizes.minTarget + 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  disabled: { opacity: 0.5 },
  icon: { width: 24, marginRight: 12, alignItems: "center" },
  label: { flexShrink: 1 },
  title: { fontSize: 15.5, lineHeight: 20 },
  hint: { marginTop: 2 },
  value: { flex: 1, alignItems: "flex-end", paddingLeft: 12 },
  valueText: { fontSize: 15, lineHeight: 20, textAlign: "right" },
  control: { marginLeft: "auto", paddingLeft: 12, maxWidth: "70%" },
  arrow: { marginLeft: "auto", paddingLeft: 12 },
  arrowAfterControl: { marginLeft: 8 },
});
