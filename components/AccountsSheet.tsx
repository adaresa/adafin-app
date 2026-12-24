import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type React from "react";
import { useCallback, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideIcon } from "@/design/components/TideIcon";
import { useSheetOpenState } from "@/hooks/useSheetOpenState";
import { useJellyfin } from "@/providers/JellyfinProvider";
import type {
  SavedServer,
  SavedServerAccount,
} from "@/utils/secureCredentials";
import { serverLine } from "@/utils/serverUrl/serverLine";
import { KeyboardSheet } from "./KeyboardSheet";

const SECURITY_LABELS = {
  none: "save_account.no_protection",
  pin: "save_account.pin_code",
  password: "save_account.password",
} as const;

interface AccountsSheetProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  server: SavedServer | null;
  onAccountSelect: (account: SavedServerAccount) => void;
  onAddAccount: () => void;
  onAccountDeleted?: () => void;
}

export const AccountsSheet: React.FC<AccountsSheetProps> = ({
  open,
  setOpen,
  server,
  onAccountSelect,
  onAddAccount,
  onAccountDeleted,
}) => {
  const { t } = useTranslation();
  const { removeSavedCredential } = useJellyfin();
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);

  const handleDismissed = useSheetOpenState(bottomSheetModalRef, open);

  const handleSheetChanges = useCallback(
    (index: number) => {
      if (index === -1) {
        setOpen(false);
      }
    },
    [setOpen],
  );

  const handleDeleteAccount = async (account: SavedServerAccount) => {
    if (!server) return;

    Alert.alert(
      t("server.remove_saved_login"),
      t("server.remove_account_description", { username: account.username }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.remove"),
          style: "destructive",
          onPress: async () => {
            await removeSavedCredential(server.address, account.userId);
            onAccountDeleted?.();
          },
        },
      ],
    );
  };

  const renderRightActions = (account: SavedServerAccount) => (
    <Pressable
      onPress={() => handleDeleteAccount(account)}
      style={styles.remove}
      accessibilityRole='button'
      accessibilityLabel={t("server.remove_saved_login")}
    >
      <TideIcon name='trash' size={20} color={tide.bg} />
    </Pressable>
  );

  if (!server) return null;

  return (
    <KeyboardSheet
      sheetRef={bottomSheetModalRef}
      title={t("server.select_account")}
      subtitle={serverLine(server.address, server.name)}
      onClose={() => setOpen(false)}
      onDismiss={handleDismissed}
      onChange={handleSheetChanges}
    >
      <ListGroup description={t("server.swipe_to_remove")}>
        {server.accounts.map((account) => (
          <ReanimatedSwipeable
            key={account.userId}
            renderRightActions={() => renderRightActions(account)}
            overshootRight={false}
          >
            {/* Opaque: the swipe's button waits behind the row. */}
            <View style={styles.row}>
              <ListItem
                icon='person'
                title={account.username}
                subtitle={t(SECURITY_LABELS[account.securityType])}
                showArrow
                accessibilityActions={[
                  { name: "delete", label: t("server.remove_saved_login") },
                ]}
                onAccessibilityAction={() => handleDeleteAccount(account)}
                onPress={() => {
                  setOpen(false);
                  onAccountSelect(account);
                }}
              />
            </View>
          </ReanimatedSwipeable>
        ))}
      </ListGroup>
      <Button
        label={t("server.add_account")}
        variant='quiet'
        icon='add'
        onPress={() => {
          setOpen(false);
          onAddAccount();
        }}
        style={styles.add}
      />
    </KeyboardSheet>
  );
};

const styles = StyleSheet.create({
  row: { backgroundColor: tide.surface },
  remove: {
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 22,
    backgroundColor: tide.danger,
  },
  add: { marginTop: 20 },
});
