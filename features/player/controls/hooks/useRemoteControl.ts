import { useEffect, useRef } from "react";
import { Alert } from "react-native";
import { useTVBackPress } from "@/hooks/useTVBackPress";
import { useTVEventHandler } from "@/hooks/useTVEventHandler";
import i18n from "@/i18n";
import { useSettings } from "@/utils/atoms/settings";

interface UseRemoteControlProps {
  /** False while another screen or a prompt has the remote. */
  enabled?: boolean;
  showControls: boolean;
  togglePlay?: () => void;
  onBack?: () => void;
  onHideControls?: () => void;
  videoTitle?: string;
  isProgressBarFocused?: boolean;
  onSeekLeft?: () => void;
  onSeekRight?: () => void;
  onMinimalSeekLeft?: () => void;
  onMinimalSeekRight?: () => void;
  onInteraction?: () => void;
  onLongSeekLeftStart?: () => void;
  onLongSeekRightStart?: () => void;
  onLongSeekStop?: () => void;
  onVerticalDpad?: () => void;
  onWillExit?: () => void;
  onCancelExit?: () => void;
}

/** TV remote keys the native focus system does not handle: back, play/pause, seeks. */
export function useRemoteControl({
  enabled = true,
  showControls,
  togglePlay,
  onBack,
  onHideControls,
  videoTitle,
  isProgressBarFocused,
  onSeekLeft,
  onSeekRight,
  onMinimalSeekLeft,
  onMinimalSeekRight,
  onInteraction,
  onLongSeekLeftStart,
  onLongSeekRightStart,
  onLongSeekStop,
  onVerticalDpad,
  onWillExit,
  onCancelExit,
}: UseRemoteControlProps) {
  const { settings } = useSettings();
  const confirmBeforeStoppingRef = useRef(
    settings.confirmBeforeStoppingPlayback,
  );

  // Refs: the back handler subscribes once.
  const showControlsRef = useRef(showControls);
  const onHideControlsRef = useRef(onHideControls);
  const onBackRef = useRef(onBack);
  const videoTitleRef = useRef(videoTitle);
  const onWillExitRef = useRef(onWillExit);
  const onCancelExitRef = useRef(onCancelExit);

  useEffect(() => {
    showControlsRef.current = showControls;
    onHideControlsRef.current = onHideControls;
    onBackRef.current = onBack;
    videoTitleRef.current = videoTitle;
    onWillExitRef.current = onWillExit;
    onCancelExitRef.current = onCancelExit;
    confirmBeforeStoppingRef.current = settings.confirmBeforeStoppingPlayback;
  }, [
    showControls,
    onHideControls,
    onBack,
    videoTitle,
    onWillExit,
    onCancelExit,
    settings.confirmBeforeStoppingPlayback,
  ]);

  // BackHandler owns player exit: Android TV sends hardware back here, and
  // react-native-tvos maps the Apple TV menu button to the same API.
  useTVBackPress(() => {
    if (showControlsRef.current && onHideControlsRef.current) {
      onHideControlsRef.current();
      return true;
    }
    if (onBackRef.current) {
      onWillExitRef.current?.();

      if (!confirmBeforeStoppingRef.current) {
        onBackRef.current();
        return true;
      }

      Alert.alert(
        i18n.t("player.stopPlayback"),
        videoTitleRef.current
          ? i18n.t("player.stopPlayingTitle", {
              title: videoTitleRef.current,
            })
          : i18n.t("player.stopPlayingConfirm"),
        [
          {
            text: i18n.t("common.cancel"),
            style: "cancel",
            onPress: () => onCancelExitRef.current?.(),
          },
          {
            text: i18n.t("common.stop"),
            style: "destructive",
            onPress: onBackRef.current,
          },
        ],
      );
      return true;
    }
    return false;
  }, []);

  useTVEventHandler((evt) => {
    if (!evt) return;
    // Let go in time, or a panel that opened mid-hold leaves the seek running.
    if (!enabled) {
      if (evt.eventKeyAction === 1) onLongSeekStop?.();
      return;
    }

    // Back/menu goes through useTVBackPress.
    if (evt.eventType === "menu") {
      return;
    }

    if (evt.eventType === "playPause") {
      togglePlay?.();
      onInteraction?.();
      return;
    }

    // Before the showControls check, so it works with the controls hidden.
    if (evt.eventType === "longLeft") {
      if (evt.eventKeyAction === 0 && onLongSeekLeftStart) {
        onLongSeekLeftStart();
      } else if (evt.eventKeyAction === 1 && onLongSeekStop) {
        onLongSeekStop();
      }
      return;
    }

    if (evt.eventType === "longRight") {
      if (evt.eventKeyAction === 0 && onLongSeekRightStart) {
        onLongSeekRightStart();
      } else if (evt.eventKeyAction === 1 && onLongSeekStop) {
        onLongSeekStop();
      }
      return;
    }

    if (!showControls) {
      // The focused Pressable (skip intro) takes select; controls stay hidden.
      if (evt.eventType === "select" || evt.eventType === "enter") {
        return;
      }
      if (evt.eventType === "left" && onMinimalSeekLeft) {
        onMinimalSeekLeft();
        return;
      }
      if (evt.eventType === "right" && onMinimalSeekRight) {
        onMinimalSeekRight();
        return;
      }
      if (
        (evt.eventType === "up" || evt.eventType === "down") &&
        onVerticalDpad
      ) {
        onVerticalDpad();
        return;
      }
      return;
    }

    if (isProgressBarFocused) {
      if (evt.eventType === "left" && onSeekLeft) {
        onSeekLeft();
        return;
      }
      if (evt.eventType === "right" && onSeekRight) {
        onSeekRight();
        return;
      }
    }

    onInteraction?.();
  });
}
