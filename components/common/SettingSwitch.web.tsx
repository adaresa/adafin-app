import type { SwitchProps } from "react-native";
import css from "./SettingSwitch.module.css";

/** The app's switch in a browser. It shows `value`: a refused change leaves it where it was. */
export function SettingSwitch({
  value = false,
  disabled,
  onValueChange,
  accessibilityLabel,
  testID,
}: SwitchProps) {
  return (
    <button
      type='button'
      role='switch'
      aria-checked={value}
      aria-label={accessibilityLabel}
      className={css.track}
      disabled={disabled ?? false}
      onClick={() => void onValueChange?.(!value)}
      data-testid={testID}
    >
      <span className={css.thumb} />
    </button>
  );
}
