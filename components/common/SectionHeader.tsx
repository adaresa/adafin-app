import { TouchableOpacity, View } from "react-native";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import { Text } from "./Text";

type Props = {
  title: string;
  actionLabel?: string;
  actionDisabled?: boolean;
  onPressAction?: () => void;
  /** Drawn at the end of the row — a count pill, a small action. */
  accessory?: React.ReactNode;
  /** The screen's margin. */
  inset?: number;
};

export const SectionHeader: React.FC<Props> = ({
  title,
  actionLabel,
  actionDisabled = false,
  onPressAction,
  accessory,
  inset = layout.screenMargin,
}) => {
  const shouldShowAction = Boolean(actionLabel) && Boolean(onPressAction);

  return (
    <View
      className='flex flex-row items-center justify-between mb-2'
      style={{ paddingHorizontal: inset }}
    >
      <TideText
        variant='sectionTitle'
        numberOfLines={2}
        accessibilityRole='header'
        style={{ flexShrink: 1 }}
      >
        {title}
      </TideText>
      {accessory}
      {shouldShowAction && (
        <TouchableOpacity
          onPress={onPressAction}
          disabled={actionDisabled}
          accessibilityRole='button'
          accessibilityLabel={actionLabel}
          className='py-1 pl-3'
        >
          <Text
            style={{
              color: actionDisabled ? "rgba(255,255,255,0.4)" : tide.accentText,
            }}
          >
            {actionLabel}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
};
