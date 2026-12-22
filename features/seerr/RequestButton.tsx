import { useTranslation } from "react-i18next";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";

/**
 * Sends a request. While no season is chosen it says what it waits for, on
 * the quiet fill: the accent button dimmed looked broken.
 */
export function RequestButton({
  label,
  needsSeason,
  disabled,
  onPress,
}: {
  label: string;
  needsSeason: boolean;
  disabled: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  if (needsSeason) {
    return (
      <Button
        variant='quiet'
        label={t("adafin.search.choose_season")}
        style={{ backgroundColor: tide.surface }}
      />
    );
  }
  return (
    <Button label={label} icon='add' onPress={onPress} disabled={disabled} />
  );
}
