import { useAtomValue } from "jotai";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { HeaderButton } from "@/components/common/HeaderButton";
import { HeaderIcon } from "@/components/common/HeaderIcon";
import { Image } from "@/components/common/ServerImage";
import { tide } from "@/design/colors";
import { HeaderDisc, TAB_HEADER_DISC } from "@/design/components/TabHeader";
import { TideIcon } from "@/design/components/TideIcon";
import { hairline } from "@/design/space";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getUserImageUrl } from "@/utils/jellyfin/image/getUserImageUrl";
import { ACCOUNT_HREF } from "./routes";

const useAccountImageUrl = (width: number) => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  if (!api?.basePath || !user?.Id) return null;
  return getUserImageUrl({
    serverAddress: api.basePath,
    userId: user.Id,
    primaryImageTag: user.PrimaryImageTag,
    width,
  });
};

export function AccountAvatar({ size }: { size: number }) {
  const uri = useAccountImageUrl(Math.round(size * 3));
  return (
    <View
      style={[
        styles.circle,
        { width: size, height: size, borderRadius: size / 2 },
      ]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={{ width: size, height: size }}
          contentFit='cover'
          accessibilityIgnoresInvertColors
        />
      ) : (
        <TideIcon name='person' size={size * 0.56} color={tide.text2} />
      )}
    </View>
  );
}

/** The rim of disc left around the picture. */
const PICTURE_SIZE = TAB_HEADER_DISC - 8;

/** A disc like its neighbours': the profile picture inside it, else the person glyph. */
export function AccountButton() {
  const { t } = useTranslation();
  const router = useRouter();
  const uri = useAccountImageUrl(Math.round(PICTURE_SIZE * 3));
  // A stale tag, a 404 or no connection: the glyph, not an empty button.
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const showPicture = uri !== null && uri !== failedUri;
  return (
    <HeaderDisc>
      <HeaderButton
        onPress={() => router.push(ACCOUNT_HREF)}
        accessibilityRole='button'
        accessibilityLabel={t("adafin.shell.account")}
        testID='account-button'
        hitSlop={0}
        style={styles.fill}
      >
        {showPicture ? (
          <Image
            source={{ uri }}
            style={styles.picture}
            contentFit='cover'
            accessibilityIgnoresInvertColors
            onError={() => setFailedUri(uri)}
            testID='account-button-picture'
          />
        ) : (
          <HeaderIcon name='account' />
        )}
      </HeaderButton>
    </HeaderDisc>
  );
}

const styles = StyleSheet.create({
  fill: { width: TAB_HEADER_DISC, height: TAB_HEADER_DISC },
  picture: {
    width: PICTURE_SIZE,
    height: PICTURE_SIZE,
    borderRadius: PICTURE_SIZE / 2,
  },
  circle: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: tide.surface2,
    borderWidth: hairline.width,
    borderColor: hairline.color,
  },
});
