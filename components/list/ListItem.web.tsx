import { isValidElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { tide } from "@/design/colors";
import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import css from "./list.module.css";

interface Props {
  title?: string | null;
  subtitle?: string | null;
  subtitleColor?: "default" | "red";
  value?: string | null;
  children?: ReactNode;
  iconAfter?: ReactNode;
  icon?: TideIconName;
  showArrow?: boolean;
  /** `accent` is a row that does something here; `red` one that removes something. */
  textColor?: "default" | "accent" | "red";
  onPress?: () => void;
  disabled?: boolean;
  disabledByAdmin?: boolean;
  testID?: string;
}

/** The phone's row, in a browser: all of it answers the pointer, a switch included. */
export function ListItem({
  title,
  subtitle,
  subtitleColor,
  value,
  children,
  iconAfter,
  icon,
  showArrow = false,
  textColor = "default",
  onPress,
  disabled = false,
  disabledByAdmin = false,
  testID,
}: Props) {
  const { t } = useTranslation();
  const hint = disabledByAdmin
    ? t("home.settings.disabled_by_admin")
    : subtitle;
  const isDisabled = disabled || disabledByAdmin;
  const look = `${css.row} ${isDisabled ? css.disabled : ""}`;
  const danger = subtitleColor === "red" && !disabledByAdmin;

  const content = (
    <>
      {icon ? (
        <span className={css.icon}>
          <TideIcon
            name={icon}
            size={20}
            color={textColor === "red" ? tide.danger : tide.text2}
          />
        </span>
      ) : null}
      <span className={css.label}>
        <span className={textColor === "default" ? undefined : css[textColor]}>
          {title}
        </span>
        {hint ? (
          <span className={`${css.hint} ${danger ? css.red : ""}`}>{hint}</span>
        ) : null}
      </span>
      {value ? <span className={css.value}>{value}</span> : null}
      {children ? <span className={css.control}>{children}</span> : null}
      {showArrow ? (
        <span className={css.arrow}>
          <TideIcon name='chevronRight' size={14} color={tide.text3} />
        </span>
      ) : null}
      {iconAfter}
    </>
  );

  // The row names its switch, and a click anywhere on it reaches the switch.
  if (isValidElement(children) && children.type === SettingSwitch) {
    return (
      // biome-ignore lint/a11y/noLabelWithoutControl: the switch is inside
      <label className={look} data-testid={testID}>
        {content}
      </label>
    );
  }
  if (!onPress) {
    return (
      <div className={look} data-testid={testID}>
        {content}
      </div>
    );
  }
  return (
    <button
      type='button'
      className={look}
      disabled={isDisabled}
      onClick={onPress}
      data-testid={testID}
    >
      {content}
    </button>
  );
}
