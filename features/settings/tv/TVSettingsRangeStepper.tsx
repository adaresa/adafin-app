import { TVSettingsStepper } from "@/components/tv";

interface TVSettingsRangeStepperProps {
  label: string;
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  disabledByAdmin?: boolean;
}

/** A stepper that moves its value by `step`, clamped to [min, max]. */
export function TVSettingsRangeStepper({
  value,
  step,
  min,
  max,
  onChange,
  ...row
}: TVSettingsRangeStepperProps) {
  return (
    <TVSettingsStepper
      {...row}
      value={value}
      onDecrease={() => onChange(Math.max(min, value - step))}
      onIncrease={() => onChange(Math.min(max, value + step))}
    />
  );
}
