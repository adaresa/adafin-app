import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { tide } from "@/design/colors";
import { PressableScale } from "@/design/components/PressableScale";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { AccountAvatar } from "@/features/shell/AccountButton";
import { SWITCH_ACCOUNT_HREF } from "@/features/shell/routes";
import useRouter from "@/hooks/useAppRouter";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { getPreviousServers } from "@/utils/secureCredentials";
import { serverLine } from "@/utils/serverUrl/serverLine";

const AVATAR_SIZE = 52;

/** Who is signed in and where, first on Settings; a tap switches. */
export function AccountHeader() {
  const { t } = useTranslation();
  const router = useRouter();
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  const name = user?.Name ?? "";
  const server = serverLine(
    api?.basePath,
    getPreviousServers().find((saved) => saved.address === api?.basePath)?.name,
  );

  return (
    <ListGroup>
      <PressableScale
        onPress={() => router.push(SWITCH_ACCOUNT_HREF)}
        highlight={tide.surface2}
        style={styles.row}
        accessibilityRole='button'
        accessibilityLabel={`${name}, ${server}`}
        accessibilityHint={t("adafin.shell.switch_account")}
      >
        <AccountAvatar size={AVATAR_SIZE} />
        <View style={styles.text}>
          <TideText variant='sectionTitle' numberOfLines={1}>
            {name}
          </TideText>
          <TideText variant='secondary' color='text2' numberOfLines={1}>
            {server}
          </TideText>
        </View>
        <TideIcon name='chevronRight' size={14} color={tide.text3} />
      </PressableScale>
    </ListGroup>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  text: { flex: 1, gap: 2 },
});
