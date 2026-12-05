import { Ionicons } from "@expo/vector-icons";
import type React from "react";
import { useEffect, useRef } from "react";
import {
  Platform,
  TVFocusGuideView,
  View,
  type ViewInstance,
} from "react-native";
import { Text } from "@/components/common/Text";
import { TVButton } from "@/components/tv/TVButton";
import { useScaledTVTypography } from "@/constants/TVTypography";
import { requestTVFocus } from "@/utils/requestTVFocus";
import { scaleSize } from "@/utils/scaleSize";

// One fixed width: neighbours of uneven size read as a rendering bug on TV.
const ACTION_WIDTH = scaleSize(210);
const DISABLED_OPACITY = 0.4;
// Long enough for the sheet's route to have left the screen.
const FOCUS_RESTORE_DELAY_MS = 300;

export interface TVLibraryToolbarAction {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}

interface Props {
  title: string;
  tabs?: React.ReactNode;
  actions: TVLibraryToolbarAction[];
  /** Hidden, not unmounted: remounted, the first one's preferred focus would pull the focus off the tab just pressed. */
  actionsHidden?: boolean;
  summary?: string;
  /** A closed sheet leaves Android TV with nothing focused; this hands it back by key. A new object asks again. */
  focusRequest?: { key: string } | null;
}

// A focus guide as wide as the page: tvOS only moves the focus straight ahead, and the
// posters are narrower than this row.
export const TVLibraryToolbar: React.FC<Props> = ({
  title,
  tabs,
  actions,
  actionsHidden = false,
  summary,
  focusRequest,
}) => {
  const typography = useScaledTVTypography();
  const buttons = useRef<Record<string, ViewInstance | null>>({});

  // A disabled Play all cannot take preferred focus while the movie grid loads;
  // tvOS can then fall back to Home's native tab.
  const preferredActionKey =
    Platform.isTV && Platform.OS === "ios" && actions[0]?.key === "play"
      ? (
          actions.find((action) => action.key === "sort" && !action.disabled) ??
          actions.find((action) => !action.disabled)
        )?.key
      : actions[0]?.key;

  useEffect(() => {
    if (!focusRequest) return;
    const timer = setTimeout(
      () => requestTVFocus(buttons.current[focusRequest.key]),
      FOCUS_RESTORE_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [focusRequest]);

  return (
    <View style={{ paddingBottom: scaleSize(24) }}>
      <TVFocusGuideView
        autoFocus
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: scaleSize(24),
        }}
      >
        <Text
          numberOfLines={1}
          style={{
            fontSize: typography.heading,
            fontWeight: "bold",
            color: "#FFFFFF",
            flexShrink: 1,
          }}
        >
          {title}
        </Text>
        {tabs}
        <View style={{ flex: 1 }} />
        <View
          style={{
            display: actionsHidden ? "none" : "flex",
            flexDirection: "row",
            gap: scaleSize(12),
          }}
        >
          {actions.map(({ key, icon, label, onPress, disabled }) => (
            <TVButton
              key={key}
              onPress={onPress}
              disabled={disabled}
              variant='glass'
              hasTVPreferredFocus={key === preferredActionKey}
              refSetter={(ref) => {
                buttons.current[key] = ref;
              }}
              style={{
                width: ACTION_WIDTH,
                opacity: disabled ? DISABLED_OPACITY : 1,
              }}
            >
              <Ionicons
                name={icon}
                size={scaleSize(24)}
                color='#FFFFFF'
                style={{ marginRight: scaleSize(8) }}
              />
              <Text
                numberOfLines={1}
                style={{
                  fontSize: typography.callout,
                  fontWeight: "bold",
                  color: "#FFFFFF",
                  flexShrink: 1,
                }}
              >
                {label}
              </Text>
            </TVButton>
          ))}
        </View>
      </TVFocusGuideView>
      {!!summary && !actionsHidden && (
        <Text
          numberOfLines={1}
          style={{
            fontSize: typography.callout,
            color: "rgba(255,255,255,0.6)",
            paddingTop: scaleSize(16),
          }}
        >
          {summary}
        </Text>
      )}
    </View>
  );
};
