import { useTranslation } from "react-i18next";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";

const DISABLED_TINT = "#737373";

interface Props {
  onPress: () => void;
  disabled: boolean;
}

/** Plays a playlist, or a library of clips, from its first video on. */
export const LibraryPlayButton: React.FC<Props> = ({ onPress, disabled }) => {
  const { t } = useTranslation();
  return (
    <HeaderButton
      onPress={onPress}
      disabled={disabled}
      accessibilityRole='button'
      accessibilityLabel={t("library.play_all")}
    >
      <HeaderIcon name='play' tintColor={disabled ? DISABLED_TINT : "white"} />
    </HeaderButton>
  );
};
