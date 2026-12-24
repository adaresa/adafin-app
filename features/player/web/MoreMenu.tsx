import { useTranslation } from "react-i18next";
import { PLAYBACK_SPEEDS } from "@/components/PlaybackSpeedSelector";
import { Choices, MenuAction, type MenuChoice, PlayerMenu } from "./PlayerMenu";

/** The speeds people use; any other stays listed only while it is the one chosen. */
const OFFERED = [0.5, 0.75, 1, 1.25, 1.5, 2];

/** What a viewer seldom needs: speed, quality, and the rest under them. */
export function MoreMenu({
  speed,
  onSpeed,
  quality,
  onPrevious,
  info,
  onInfo,
}: {
  speed: number;
  /** Absent for a live channel, which has only its own speed. */
  onSpeed?: (speed: number) => void;
  quality: MenuChoice[];
  onPrevious?: () => void;
  info: boolean;
  onInfo?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <PlayerMenu label={t("player.more")}>
      {onSpeed ? (
        <Choices
          title={t("player.menu.speed")}
          choices={PLAYBACK_SPEEDS.filter(
            ({ value }) => OFFERED.includes(value) || value === speed,
          ).map(({ label, value }) => ({
            key: label,
            label,
            selected: value === speed,
            choose: () => onSpeed(value),
          }))}
        />
      ) : null}
      <Choices title={t("player.menu.quality")} choices={quality}>
        {onPrevious ? (
          <MenuAction
            icon='previousItem'
            label={t("player.previous_episode")}
            onPress={onPrevious}
          />
        ) : null}
        {onInfo ? (
          <MenuAction
            icon='info'
            label={t("player.menu.technical_info")}
            checked={info}
            onPress={onInfo}
          />
        ) : null}
      </Choices>
    </PlayerMenu>
  );
}
