import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import type { UserDto } from "@jellyfin/sdk/lib/generated-client/models";
import { getAuthenticationApi, getUserApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { requireOptionalNativeModule } from "expo-modules-core";
import { useAtom } from "jotai";
import type React from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
// RN's Pressable takes the touch, so a paste does not also close the keyboard.
import {
  AccessibilityInfo,
  Alert,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { KeyboardSheet } from "@/components/KeyboardSheet";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { TideIcon } from "@/design/components/TideIcon";
import { TideText } from "@/design/components/TideText";
import { sizes } from "@/design/space";
import { SettingValue } from "@/features/settings/SettingValue";
import { useHaptic } from "@/hooks/useHaptic";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { isConnectivityError } from "@/utils/errors";
import { supportsQuickConnectForOtherUsers } from "@/utils/jellyfin/serverVersion";
import { isQuickConnectEnabled } from "@/utils/seerrQuickConnect";
import { PinInput } from "../../components/inputs/PinInput";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";
import { PlatformDropdown } from "../../components/PlatformDropdown";

const CODE_LENGTH = 6;

// Stable reference so a pending users query does not churn the menu's groups.
const EMPTY_USERS: UserDto[] = [];

/** The row of Settings' list that signs another device in, and its sheet. */
export const QuickConnect: React.FC = () => {
  const isTv = Platform.isTV;
  const [api] = useAtom(apiAtom);
  const [user] = useAtom(userAtom);
  const [quickConnectCode, setQuickConnectCode] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [authorizing, setAuthorizing] = useState(false);
  // A paste and the last digit can land in the same render, and only one
  // request may go out.
  const authorizingRef = useRef(false);
  // Once a code has failed, the next one waits for Authorize.
  const [sendsByItself, setSendsByItself] = useState(true);
  // An answer for an older attempt or sheet is left alone.
  const attemptRef = useRef(0);
  // Cancels the approval of an attempt the sheet was opened again over.
  const controllerRef = useRef<AbortController | null>(null);
  const bottomSheetModalRef = useRef<BottomSheetModal>(null);
  const successHapticFeedback = useHaptic("success");
  const errorHapticFeedback = useHaptic("error");
  const isAndroid = Platform.OS === "android";

  const { t } = useTranslation();

  const isAdmin = !isTv && !!user?.Policy?.IsAdministrator;

  // Same key and shape as the other consumers, without refetching: a failed
  // refetch marks the shared query errored, which useMediaPreferences reads as not ready.
  const serverVersion = useServerVersion({
    enabled: isAdmin,
    staleTime: Number.POSITIVE_INFINITY,
  });

  // An unknown version counts as an old one.
  const canAuthorizeOthers =
    isAdmin && supportsQuickConnectForOtherUsers(serverVersion);

  const { data: users = EMPTY_USERS } = useQuery({
    queryKey: ["jellyfin", "users", "enabled"],
    queryFn: async () => {
      if (!api) return EMPTY_USERS;
      const res = await getUserApi(api).getUsers();
      return res.data.filter((u) => !u.Policy?.IsDisabled);
    },
    enabled: !!api && canAuthorizeOthers,
    // Every account on the server: kept out of the cache persisted to disk.
    gcTime: 0,
  });

  const showUserPicker =
    canAuthorizeOthers && users.some((u) => u.Id !== user?.Id);

  const pickedUser = showUserPicker
    ? users.find((u) => u.Id === selectedUserId)
    : undefined;

  // Never falls back to the administrator: a request without a user id signs
  // the other device in as the admin.
  const isPickUnavailable = selectedUserId !== undefined && !pickedUser;

  const targetUser = selectedUserId === undefined ? user : pickedUser;

  // With a user to pick, a complete code waits for Authorize, so it is not
  // approved for the administrator first.
  const sendsOnLastDigit = sendsByItself && !showUserPicker;

  // Memoized: PlatformDropdown compares its groups by reference.
  const userGroups = useMemo(
    () => [
      {
        options: users.map((u) => ({
          type: "radio" as const,
          label: u.Name ?? "",
          value: u.Id,
          selected: u.Id === targetUser?.Id,
          onPress: () =>
            setSelectedUserId(u.Id === user?.Id ? undefined : u.Id),
        })),
      },
    ],
    [users, user?.Id, targetUser?.Id],
  );

  const userPickerTrigger = useMemo(
    () => <SettingValue label={targetUser?.Name ?? ""} />,
    [targetUser?.Name],
  );

  const authorize = useCallback(
    async (code: string) => {
      if (!api || authorizingRef.current) return;
      const attempt = ++attemptRef.current;
      const current = () => attempt === attemptRef.current;
      const controller = new AbortController();
      controllerRef.current = controller;
      authorizingRef.current = true;
      setAuthorizing(true);
      setError(null);
      // Read out too: there is no dialog.
      const fail = (message: string) => {
        if (!current()) return;
        errorHapticFeedback();
        setError(message);
        setSendsByItself(false);
        AccessibilityInfo.announceForAccessibility(message);
      };
      try {
        if (isPickUnavailable) {
          fail(t("home.settings.quick_connect.selected_user_unavailable"));
          setSelectedUserId(undefined);
          return;
        }
        // Checked first: with Quick Connect off Jellyfin answers a 401, which signs
        // the user out.
        if (!(await isQuickConnectEnabled(api))) {
          fail(t("home.settings.quick_connect.disabled"));
          return;
        }
        // The sheet may have been opened again during the check.
        if (!current()) return;
        const res = await getAuthenticationApi(api).authorizeQuickConnect(
          { code, userId: targetUser?.Id },
          { signal: controller.signal },
        );
        if (!current()) return;
        if (res.status === 200 && res.data !== false) {
          successHapticFeedback();
          Alert.alert(
            t("home.settings.quick_connect.success"),
            targetUser?.Id === user?.Id
              ? t("home.settings.quick_connect.quick_connect_authorized")
              : t("home.settings.quick_connect.quick_connect_authorized_for", {
                  username: targetUser?.Name,
                }),
          );
          setQuickConnectCode("");
          bottomSheetModalRef?.current?.close();
          return;
        }
        fail(t("home.settings.quick_connect.invalid_code"));
      } catch (e) {
        fail(
          isConnectivityError(e)
            ? t("home.server_unreachable_message")
            : t("home.settings.quick_connect.invalid_code"),
        );
      } finally {
        if (current()) {
          authorizingRef.current = false;
          setAuthorizing(false);
        }
      }
    },
    [
      api,
      user?.Id,
      targetUser?.Id,
      targetUser?.Name,
      isPickUnavailable,
      t,
      successHapticFeedback,
      errorHapticFeedback,
    ],
  );

  const handleCodeChange = useCallback(
    (code: string, send = sendsOnLastDigit) => {
      setQuickConnectCode(code);
      setError(null);
      if (send && code.length === CODE_LENGTH) void authorize(code);
    },
    [authorize, sendsOnLastDigit],
  );

  const pasteCode = useCallback(async () => {
    // Builds without the expo-clipboard native module.
    if (!requireOptionalNativeModule("ExpoClipboard")) return;
    const Clipboard: typeof import("expo-clipboard") = require("expo-clipboard");
    const text = (await Clipboard.getStringAsync()) || "";
    const digits = text.replace(/\D/g, "");
    if (!digits) return;
    // Only a pasted code goes by itself.
    const isCode = new RegExp(`^\\d{${CODE_LENGTH}}$`).test(
      text.replace(/\s/g, ""),
    );
    handleCodeChange(digits.slice(0, CODE_LENGTH), isCode && sendsOnLastDigit);
  }, [handleCodeChange, sendsOnLastDigit]);

  const closeSheet = useCallback(
    () => bottomSheetModalRef.current?.close(),
    [],
  );

  // Opening the sheet starts over, the picked user included.
  const openSheet = useCallback(() => {
    controllerRef.current?.abort();
    attemptRef.current++;
    authorizingRef.current = false;
    setAuthorizing(false);
    setSendsByItself(true);
    setQuickConnectCode("");
    setSelectedUserId(undefined);
    setError(null);
    bottomSheetModalRef?.current?.present();
  }, []);

  if (isTv) return null;

  return (
    <>
      <ListItem
        icon='device'
        onPress={openSheet}
        title={t("home.settings.quick_connect.authorize_button")}
        showArrow
      />

      <KeyboardSheet
        sheetRef={bottomSheetModalRef}
        title={t("home.settings.quick_connect.quick_connect_title")}
        subtitle={t("home.settings.quick_connect.enter_the_quick_connect_code")}
        onClose={closeSheet}
      >
        <DismissKeyboardArea>
          {showUserPicker && (
            <View
              style={styles.user}
              // On Android the options open as a second sheet, which the code field's
              // keyboard would cover.
              onTouchStart={isAndroid ? () => Keyboard.dismiss() : undefined}
            >
              <ListGroup>
                <ListItem title={t("home.settings.quick_connect.user")}>
                  <PlatformDropdown
                    groups={userGroups}
                    trigger={userPickerTrigger}
                    title={t("home.settings.quick_connect.user")}
                  />
                </ListItem>
              </ListGroup>
            </View>
          )}
          <PinInput
            testID='quick-connect-code'
            value={quickConnectCode}
            onChangeText={handleCodeChange}
            // Locked while the code shown is the one being checked.
            editable={!authorizing}
            length={CODE_LENGTH}
            accessibilityLabel={t(
              "home.settings.quick_connect.enter_the_quick_connect_code",
            )}
            autoFocus
          />
          {error && (
            <TideText
              variant='secondary'
              color='danger'
              style={styles.error}
              accessibilityLiveRegion='polite'
            >
              {error}
            </TideText>
          )}
          <Pressable
            onPress={pasteCode}
            style={styles.paste}
            accessibilityRole='button'
          >
            <TideIcon name='copy' size={14} color={tide.text2} />
            <TideText variant='rowTitle' color='text2'>
              {t("home.settings.quick_connect.paste_code")}
            </TideText>
          </Pressable>
          <Button
            label={t("home.settings.quick_connect.authorize")}
            onPress={() => authorize(quickConnectCode)}
            disabled={quickConnectCode.length !== CODE_LENGTH}
            loading={authorizing}
          />
        </DismissKeyboardArea>
      </KeyboardSheet>
    </>
  );
};

const styles = StyleSheet.create({
  user: { marginBottom: 20 },
  error: { textAlign: "center", marginTop: 12 },
  paste: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 8,
    minHeight: sizes.minTarget,
    marginVertical: 8,
    paddingHorizontal: 16,
  },
});
