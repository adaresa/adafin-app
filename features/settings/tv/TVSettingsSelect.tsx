import type { TVOptionItem } from "@/components/tv";
import { TVSettingsOptionButton } from "@/components/tv";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";

/** Marks the option whose value is `current` as the selected one. */
export const choices = <T,>(
  current: T,
  items: { label: string; value: T }[],
): TVOptionItem<T>[] =>
  items.map((item) => ({ ...item, selected: item.value === current }));

interface TVSettingsSelectProps<T> {
  label: string;
  /** The option modal's title, when it is not the row's label. */
  title?: string;
  options: TVOptionItem<T>[];
  /** The row's value while no option is selected. */
  fallback: string;
  onSelect: (value: T) => void;
  disabled?: boolean;
  disabledByAdmin?: boolean;
}

/** A settings row showing the selected option, opening the option modal. */
export function TVSettingsSelect<T>({
  label,
  title = label,
  options,
  fallback,
  onSelect,
  disabled,
  disabledByAdmin,
}: TVSettingsSelectProps<T>) {
  const { showOptions } = useTVOptionModal();
  return (
    <TVSettingsOptionButton
      label={label}
      value={options.find((o) => o.selected)?.label || fallback}
      disabled={disabled}
      disabledByAdmin={disabledByAdmin}
      onPress={() => showOptions({ title, options, onSelect })}
    />
  );
}
