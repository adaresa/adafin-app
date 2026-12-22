import { MaterialCommunityIcons } from "@expo/vector-icons";
import { TouchableOpacity, View, type ViewProps } from "react-native";
import { tide } from "@/design/colors";
import {
  type SeerrStatusTone,
  seerrStatusBadge,
} from "@/features/seerr/statusBadge";
import { MediaStatus } from "@/features/seerr/types";

interface Props {
  mediaStatus?: MediaStatus;
  showRequestIcon: boolean;
  onPress?: () => void;
  small?: boolean;
  /** Draws the request "+" in grey, for a list with one on every row. */
  quietRequest?: boolean;
}

// Seerr's colours for each tone (StatusBadgeMini), but for the request "+": an action takes the accent.
const TONE_CLASSES: Record<SeerrStatusTone, string> = {
  processing: "bg-indigo-500 border-indigo-400 ring-indigo-400 text-indigo-100",
  available: "bg-green-600 border-green-400 ring-green-400 text-green-100",
  pending: "bg-yellow-500 border-yellow-400 ring-yellow-400 text-yellow-100",
  blocklisted: "bg-red-500 border-white-400 ring-white-400 text-white",
  partial: "bg-green-500 border-green-400 ring-green-400 text-green-100",
  request: "bg-accent-600",
};

const SeerrStatusIcon: React.FC<Props & ViewProps> = ({
  mediaStatus,
  showRequestIcon,
  onPress,
  small = false,
  quietRequest = false,
  ...props
}) => {
  // Derived on each render, so a title back to none clears its badge.
  const badge = seerrStatusBadge(mediaStatus, showRequestIcon);
  const isRequest = badge?.tone === "request";
  const toneClasses =
    badge &&
    (isRequest && quietRequest ? "bg-gray-700/40" : TONE_CLASSES[badge.tone]);

  return (
    badge && (
      <TouchableOpacity onPress={onPress} disabled={onPress === undefined}>
        <View
          className={`${toneClasses} rounded-full ${small ? "h-5 w-5" : "h-6 w-6"} flex items-center justify-center ${props.className}`}
          {...props}
        >
          <MaterialCommunityIcons
            name={badge.icon}
            size={small ? 14 : 18}
            color={isRequest && !quietRequest ? tide.onAccent : "white"}
          />
        </View>
      </TouchableOpacity>
    )
  );
};

export default SeerrStatusIcon;
