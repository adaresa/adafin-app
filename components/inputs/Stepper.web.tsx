import { useTranslation } from "react-i18next";
import { TideIcon } from "@/design/components/TideIcon";
import css from "./Stepper.module.css";

interface StepperProps {
  value: number;
  disabled?: boolean;
  step: number;
  min: number;
  max: number;
  onUpdate: (value: number) => void;
  appendValue?: string;
  formatValue?: (value: number) => string;
}

export function Stepper({
  value,
  disabled = false,
  step,
  min,
  max,
  onUpdate,
  appendValue = "",
  formatValue,
}: StepperProps) {
  const { t } = useTranslation();
  return (
    <span className={css.stepper}>
      <button
        type='button'
        disabled={disabled || value <= min}
        aria-label={t("adafin.design.decrease")}
        onClick={() => onUpdate(Math.max(min, value - step))}
      >
        <TideIcon name='minus' size={14} />
      </button>
      <output aria-live='polite'>
        {`${formatValue ? formatValue(value) : value}${appendValue}`}
      </output>
      <button
        type='button'
        disabled={disabled || value >= max}
        aria-label={t("adafin.design.increase")}
        onClick={() => onUpdate(Math.min(max, value + step))}
      >
        <TideIcon name='add' size={14} />
      </button>
    </span>
  );
}
