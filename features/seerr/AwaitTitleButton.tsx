import { Ionicons } from "@expo/vector-icons";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { StyleProp, ViewStyle } from "react-native";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import { AWAITED_TITLE_EVENT } from "@/constants/Notifications";
import type {
  MediaType,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { useAwaitedTitles } from "@/hooks/useAwaitedTitles";
import { useMyNotifications } from "@/hooks/useMyNotifications";
import { awaitRequestFrom, showsAwaitButton } from "@/utils/awaitedTitles";
import { createSubmission } from "@/utils/submission";

// Phone only: a TV gets no notifications.
export const AwaitTitleButton: React.FC<{
  details: MovieDetails | TvDetails | undefined;
  mediaType: MediaType;
  seerrUserId: number | undefined;
  className?: string;
  // NativeWind hands the classes a caller gives as this style.
  style?: StyleProp<ViewStyle>;
}> = ({ details, mediaType, seerrUserId, className = "", style }) => {
  const { t } = useTranslation();
  const { mine } = useMyNotifications();
  const offered = !!mine?.events.some(
    (event) => event.key === AWAITED_TITLE_EVENT,
  );
  const { supported, titles, isAwaited, add, remove } = useAwaitedTitles({
    enabled: offered,
  });
  // One press at a time: a second one on its way would undo the first.
  const submission = useRef(createSubmission()).current;
  const [busy, setBusy] = useState(false);

  const request = awaitRequestFrom(details, mediaType);
  // Nothing until the plugin has answered both: better late than appearing then going.
  if (!supported || !titles || !mine || !request) return null;

  const waiting = isAwaited(request.mediaType, request.tmdbId);
  if (
    !waiting &&
    !showsAwaitButton({ details, seerrUserId, events: mine.events })
  ) {
    return null;
  }

  const label = t(
    waiting ? "seerr.awaited.waiting" : "seerr.awaited.notify_me",
  );
  return (
    <Button
      className={`bg-purple-600/50 border-purple-400 ring-purple-400 text-purple-100 ${className}`}
      style={[{ borderWidth: 1, borderStyle: "solid" }, style]}
      accessibilityLabel={label}
      accessibilityHint={waiting ? t("seerr.awaited.stop_hint") : undefined}
      accessibilityState={{ selected: waiting }}
      disabled={busy}
      onPress={async () => {
        if (!submission.start()) return;
        setBusy(true);
        try {
          await (waiting
            ? remove(request.mediaType, request.tmdbId)
            : add(request));
        } finally {
          submission.finish();
          setBusy(false);
        }
      }}
      iconLeft={
        <Ionicons
          name={waiting ? "notifications" : "notifications-outline"}
          size={20}
          color='white'
        />
      }
    >
      <Text className='text-sm'>{label}</Text>
    </Button>
  );
};
