import type {
  BaseItemDto,
  MediaSourceInfo,
} from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { MenuListItem } from "./list/MenuListItem";
import type { OptionGroup } from "./PlatformDropdown";

interface Props {
  item: BaseItemDto;
  onChange: (value: MediaSourceInfo) => void;
  selected?: MediaSourceInfo | null;
}

export const MediaSourceSelector: React.FC<Props> = ({
  item,
  onChange,
  selected,
}) => {
  const isTv = Platform.isTV;
  const { t } = useTranslation();

  const getDisplayName = useCallback((source: MediaSourceInfo) => {
    const videoStream = source.MediaStreams?.find((x) => x.Type === "Video");
    if (videoStream?.DisplayTitle) {
      return videoStream.DisplayTitle;
    }

    if (source.Name) {
      return source.Name;
    }

    return `Source ${source.Id}`;
  }, []);

  const selectedName = useMemo(() => {
    if (!selected) return "";
    return getDisplayName(selected);
  }, [selected, getDisplayName]);

  const optionGroups: OptionGroup[] = useMemo(
    () => [
      {
        options:
          item.MediaSources?.map((source) => ({
            type: "radio" as const,
            label: getDisplayName(source),
            value: source,
            selected: source.Id === selected?.Id,
            onPress: () => onChange(source),
          })) || [],
      },
    ],
    [item.MediaSources, selected, getDisplayName, onChange],
  );

  if (isTv) return null;

  return (
    <MenuListItem
      title={t("item_card.video")}
      value={selectedName}
      groups={optionGroups}
    />
  );
};
