import { Feather, Ionicons } from "@expo/vector-icons";
import {
  BottomSheetBackdrop,
  type BottomSheetBackdropProps,
  type BottomSheetModal,
  BottomSheetView,
} from "@gorhom/bottom-sheet";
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
  View,
  type ViewProps,
} from "react-native";
import { DismissKeyboardArea } from "@/components/common/DismissKeyboardArea";
import { SheetModal } from "@/components/common/SheetModal";
import { useHaptic } from "@/hooks/useHaptic";
import { useServerVersion } from "@/hooks/useServerVersion";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { isConnectivityError } from "@/utils/errors";
import { supportsQuickConnectForOtherUsers } from "@/utils/jellyfin/serverVersion";
import { isQuickConnectEnabled } from "@/utils/seerrQuickConnect";
import { Button } from "../../components/Button";
import { Text } from "../../components/common/Text";
import { PinInput } from "../../components/inputs/PinInput";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";
import { PlatformDropdown } from "../../components/PlatformDropdown";

interface Props extends ViewProps {}

const CODE_LENGTH = 6;

// The admin's user row does not fit above the keyboard in a smaller sheet.
const SHEET_SNAP_POINT = "40%";
const SHEET_SNAP_POINT_WITH_USER_PICKER = "50%";

// Stable reference so a pending users query does not churn the menu's groups.
const EMPTY_USERS: UserDto[] = [];

export const QuickConnect: React.FC<Props> = ({ ...props }) => {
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

  const snapPoints = useMemo(() => {
    if (Platform.OS === "android") return ["100%"];
    return [
      showUserPicker ? SHEET_SNAP_POINT_WITH_USER_PICKER : SHEET_SNAP_POINT,
    ];
  }, [showUserPicker]);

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
    () => (
      <View className='bg-neutral-900 h-10 rounded-xl border-neutral-800 border px-3 py-2 flex flex-row items-center justify-between'>
        <Text numberOfLines={1} className='flex-1 mr-2'>
          {targetUser?.Name}
        </Text>
        <Ionicons name='chevron-expand-sharp' size={18} color='#5A5960' />
      </View>
    ),
    [targetUser?.Name],
  );

  const renderBackdrop = useCallback(
    (props: BottomSheetBackdropProps) => (
      <BottomSheetBackdrop
        {...props}
        disappearsOnIndex={-1}
        appearsOnIndex={0}
      />
    ),
    [],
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
    <View {...props}>
      <ListGroup title={t("home.settings.quick_connect.quick_connect_title")}>
        <ListItem
          onPress={openSheet}
          title={t("home.settings.quick_connect.authorize_button")}
          textColor='blue'
        />
      </ListGroup>

      <SheetModal
        ref={bottomSheetModalRef}
        snapPoints={snapPoints}
        handleIndicatorStyle={{
          backgroundColor: "white",
        }}
        backgroundStyle={{
          backgroundColor: "#171717",
        }}
        backdropComponent={renderBackdrop}
        keyboardBehavior={isAndroid ? "fillParent" : "interactive"}
        keyboardBlurBehavior='restore'
        android_keyboardInputMode='adjustResize'
        topInset={isAndroid ? 0 : undefined}
      >
        <BottomSheetView>
          <DismissKeyboardArea>
            <View className='flex flex-col space-y-4 px-4 pb-8 pt-2'>
              <View>
                <Text className='font-bold text-2xl text-neutral-100'>
                  {t("home.settings.quick_connect.quick_connect_title")}
                </Text>
              </View>
              {/* A release build drops the space-y classes. */}
              <View style={{ gap: 16 }}>
                {showUserPicker && (
                  <View
                    className='flex flex-col'
                    // On Android the options open as a second sheet, which the code field's
                    // keyboard would cover.
                    onTouchStart={
                      isAndroid ? () => Keyboard.dismiss() : undefined
                    }
                  >
                    <Text className='opacity-50 mb-1 text-xs'>
                      {t("home.settings.quick_connect.user")}
                    </Text>
                    <PlatformDropdown
                      groups={userGroups}
                      trigger={userPickerTrigger}
                      title={t("home.settings.quick_connect.user")}
                    />
                  </View>
                )}
                <View className='p-4 border border-neutral-800 rounded-xl bg-neutral-900 w-full space-y-4'>
                  <Text className='text-neutral-400 text-center'>
                    {t(
                      "home.settings.quick_connect.enter_the_quick_connect_code",
                    )}
                  </Text>
                  <PinInput
                    testID='quick-connect-code'
                    value={quickConnectCode}
                    onChangeText={handleCodeChange}
                    // Locked while the code shown is the one being checked.
                    editable={!authorizing}
                    length={CODE_LENGTH}
                    style={{ paddingHorizontal: 16 }}
                    autoFocus
                  />
                  {error && (
                    <Text
                      className='text-red-500 text-center'
                      accessibilityLiveRegion='polite'
                    >
                      {error}
                    </Text>
                  )}
                  <Pressable
                    onPress={pasteCode}
                    className='flex-row items-center justify-center self-center'
                  >
                    <Feather name='clipboard' size={15} color='#a3a3a3' />
                    <Text className='text-neutral-400 ml-2'>
                      {t("home.settings.quick_connect.paste_code")}
                    </Text>
                  </Pressable>
                </View>
              </View>
              <Button
                className='mt-auto'
                onPress={() => authorize(quickConnectCode)}
                disabled={quickConnectCode.length !== CODE_LENGTH}
                loading={authorizing}
                color='purple'
              >
                {t("home.settings.quick_connect.authorize")}
              </Button>
            </View>
          </DismissKeyboardArea>
        </BottomSheetView>
      </SheetModal>
    </View>
  );
};
