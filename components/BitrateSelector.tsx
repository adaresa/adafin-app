import type { TFunction } from "i18next";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { BITRATES, type Bitrate } from "@/constants/Playback";
import { bitrateLabel, PLAYBACK_BITRATES } from "@/utils/bitrate";
import { MenuListItem } from "./list/MenuListItem";
import type { OptionGroup } from "./PlatformDropdown";

export type { Bitrate } from "@/constants/Playback";
export { BITRATES };

/** The qualities offered on phone and TV, Auto first; keyed, as Auto and Max carry no bitrate. */
export const bitrateOptions = (
  t: TFunction,
  selected?: Pick<Bitrate, "key"> | null,
) =>
  PLAYBACK_BITRATES.map((bitrate) => ({
    label: bitrateLabel(t, bitrate),
    value: bitrate,
    selected: bitrate.key === selected?.key,
  }));

interface Props {
  onChange: (value: Bitrate) => void;
  selected?: Bitrate | null;
}

export const BitrateSelector: React.FC<Props> = ({ onChange, selected }) => {
  const isTv = Platform.isTV;
  const { t } = useTranslation();

  const optionGroups: OptionGroup[] = useMemo(
    () => [
      {
        options: BITRATES.map((bitrate) => ({
          type: "radio" as const,
          label: bitrate.key,
          value: bitrate,
          selected: bitrate.key === selected?.key,
          onPress: () => onChange(bitrate),
        })),
      },
    ],
    [selected, onChange],
  );

  if (isTv) return null;

  return (
    <MenuListItem
      title={t("item_card.quality")}
      value={selected ? bitrateLabel(t, selected) : ""}
      groups={optionGroups}
    />
  );
};
