import type React from "react";
import { useState } from "react";
import { StyleSheet } from "react-native";
import { Image } from "@/components/common/ServerImage";
import { TVText } from "@/components/tv/TVText";
import { getUserImageUrl } from "@/utils/jellyfin/image/getUserImageUrl";
import type { SavedServerAccount } from "@/utils/secureCredentials";
import { TVCircleButton } from "./TVCircleButton";

const BADGES = { pin: "keypad", password: "lock", none: undefined } as const;

export const TVUserIcon: React.FC<{
  account: SavedServerAccount;
  serverAddress: string;
  onPress: () => void;
  hasTVPreferredFocus?: boolean;
  disabled?: boolean;
}> = ({ account, serverAddress, ...button }) => {
  const [failed, setFailed] = useState(false);
  const { userId, primaryImageTag, securityType, username } = account;
  const uri =
    primaryImageTag && !failed
      ? getUserImageUrl({ serverAddress, userId, primaryImageTag, width: 280 })
      : null;
  return (
    <TVCircleButton {...button} label={username} badge={BADGES[securityType]}>
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit='cover'
          onError={() => setFailed(true)}
        />
      ) : (
        <TVText variant='display' color='text2'>
          {username.charAt(0).toUpperCase()}
        </TVText>
      )}
    </TVCircleButton>
  );
};
