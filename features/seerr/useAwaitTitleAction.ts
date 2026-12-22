import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AWAITED_TITLE_EVENT } from "@/constants/Notifications";
import type { DetailAction } from "@/features/detail/DetailActions";
import type {
  MediaType,
  MovieDetails,
  TvDetails,
} from "@/features/seerr/types";
import { useAwaitedTitles } from "@/hooks/useAwaitedTitles";
import { useMyNotifications } from "@/hooks/useMyNotifications";
import { awaitRequestFrom, showsAwaitButton } from "@/utils/awaitedTitles";
import { createSubmission } from "@/utils/submission";

/**
 * "Notify me" on a Seerr title's page, for one the server lacks; undefined
 * where it is not offered. Phone only: a TV gets no notifications.
 */
export const useAwaitTitleAction = ({
  details,
  mediaType,
  seerrUserId,
}: {
  details: MovieDetails | TvDetails | undefined;
  mediaType: MediaType;
  seerrUserId: number | undefined;
}): DetailAction | undefined => {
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
  if (!supported || !titles || !mine || !request) return undefined;

  const waiting = isAwaited(request.mediaType, request.tmdbId);
  if (
    !waiting &&
    !showsAwaitButton({ details, seerrUserId, events: mine.events })
  ) {
    return undefined;
  }

  const toggle = async () => {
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
  };

  return {
    key: "notify",
    label: t(waiting ? "seerr.awaited.action_on" : "seerr.awaited.action"),
    icon: waiting ? "bellFilled" : "bell",
    active: waiting,
    haptic: "toggle",
    accessibilityLabel: waiting
      ? `${t("seerr.awaited.waiting")}, ${t("seerr.awaited.stop_hint")}`
      : t("seerr.awaited.notify_me"),
    onPress: busy ? undefined : () => void toggle(),
  };
};
