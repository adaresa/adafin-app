import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/adafin/design/colors";
import { TideIcon } from "@/adafin/design/components/TideIcon";
import { hairline } from "@/adafin/design/space";
import { HeaderButton } from "@/components/common/HeaderButton";
import { Image } from "@/components/common/ServerImage";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getUserImageUrl } from "@/utils/jellyfin/image/getUserImageUrl";
import { ACCOUNT_HREF } from "./routes";

/** The avatar's drawn circle; HeaderButton's hit slop makes the target 44. */
export const ACCOUNT_AVATAR_SIZE = 30;

/** The signed-in user's picture, or null when they have none. */
export const useAccountImageUrl = (width: number) => {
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

/** The user's picture in a circle, or the person glyph on surface2. */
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

/**
 * The avatar at the top right of a tab root (design brief §2.1, mockup A):
 * opens the account sheet, which replaces the More tab.
 */
export function AccountButton() {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <HeaderButton
      onPress={() => router.push(ACCOUNT_HREF)}
      style={styles.button}
      accessibilityRole='button'
      accessibilityLabel={t("adafin.shell.account")}
      testID='account-button'
    >
      <AccountAvatar size={ACCOUNT_AVATAR_SIZE} />
    </HeaderButton>
  );
}

const styles = StyleSheet.create({
  button: { height: ACCOUNT_AVATAR_SIZE, minWidth: ACCOUNT_AVATAR_SIZE },
  circle: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: tide.surface2,
    borderWidth: hairline.width,
    borderColor: hairline.color,
  },
});
