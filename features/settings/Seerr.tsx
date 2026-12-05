import { useMutation, useQuery } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { toast } from "sonner-native";
import { SeerrApi, useSeerr } from "@/features/seerr/useSeerr";
import { useIntegrationHeaders } from "@/hooks/useIntegrationHeaders";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { markExpectedError } from "@/utils/errors";
import { writeErrorLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { deleteSeerrPassword } from "@/utils/seerrPassword";
import {
  isQuickConnectEnabled,
  seerrPasswordNeeded,
  signInWithQuickConnect,
} from "@/utils/seerrQuickConnect";
import { seerrProbe } from "@/utils/serverUrl/probes/seerr";
import { resolveServerUrl } from "@/utils/serverUrl/resolve";
import { store } from "@/utils/store";
import { Button } from "../../components/Button";
import { Input } from "../../components/common/Input";
import { ServerUrlField } from "../../components/common/ServerUrlField";
import { SettingSwitch } from "../../components/common/SettingSwitch";
import { Text } from "../../components/common/Text";
import { ListGroup } from "../../components/list/ListGroup";
import { ListItem } from "../../components/list/ListItem";
import { CustomHeaderSelector } from "./CustomHeaderSelector";

export const SeerrSettings = () => {
  const { seerrUser, setSeerrUser, clearAllSeerrData } = useSeerr();

  const { t } = useTranslation();

  const [user] = useAtom(userAtom);
  const [api] = useAtom(apiAtom);
  const { settings, updateSettings, pluginSettings } = useSettings();
  // Only the URL is lockable: the user can still sign in to the pinned server.
  const urlLocked = pluginSettings?.seerrServerUrl?.locked === true;
  const apiKeyLocked = pluginSettings?.seerrApiKey?.locked === true;

  const [seerrPassword, setSeerrPassword] = useState<string | undefined>(
    undefined,
  );
  const [seerrApiKeyInput, setSeerrApiKeyInput] = useState<string>(
    settings?.seerrApiKey ?? "",
  );

  // The stored key changes after mount (plugin settings, a login). Keep the field
  // in sync so a password login never clears a key the input does not show.
  useEffect(() => {
    setSeerrApiKeyInput(settings?.seerrApiKey ?? "");
  }, [settings?.seerrApiKey]);

  const [seerrServerUrl, setSeerrServerUrl] = useState<string>(
    settings?.seerrServerUrl ?? "",
  );
  const [resolvedUrl, setResolvedUrl] = useState<string | undefined>(
    settings?.seerrServerUrl ?? undefined,
  );
  // Kept through the next attempt so the password field does not vanish.
  const [signInFailed, setSignInFailed] = useState(false);

  const { headers: customHeaders, resolveOptions } =
    useIntegrationHeaders("seerr");

  const loginToSeerrMutation = useMutation({
    mutationFn: async () => {
      if (!user?.Name)
        throw markExpectedError(
          new Error("Missing required information for login"),
        );

      // Unless pinned, trust resolvedUrl only while it matches the field, so Login
      // right after an edit never targets the previous server.
      let finalUrl = "";
      if (urlLocked) {
        finalUrl = settings?.seerrServerUrl ?? "";
      } else if (resolvedUrl && resolvedUrl === seerrServerUrl) {
        finalUrl = resolvedUrl;
      } else if (seerrServerUrl) {
        const resolved = await resolveServerUrl(seerrServerUrl, seerrProbe, {
          headers: customHeaders,
        });
        if (!resolved.ok)
          throw markExpectedError(new Error("Invalid server url"));
        finalUrl = resolved.url;
      }
      if (!finalUrl) throw markExpectedError(new Error("Missing server url"));

      const apiKey = apiKeyLocked
        ? settings?.seerrApiKey
        : seerrApiKeyInput.trim() || undefined;

      const seerrTempApi = new SeerrApi(finalUrl, customHeaders, apiKey);
      const testResult = await seerrTempApi.test();
      if (!testResult.isValid)
        throw markExpectedError(new Error("Invalid server url"));

      const startedFor = user.Id;
      const stillCurrent = () => store.get(userAtom)?.Id === startedFor;

      // Quick Connect first: when it opens a session no key or password needs
      // to be on this device.
      if (api) {
        const quickConnected = await signInWithQuickConnect(
          seerrTempApi,
          api,
          stillCurrent,
        );
        if (quickConnected)
          return {
            user: quickConnected,
            url: finalUrl,
            // A key the plugin locked stays the plugin's. One typed here is dropped.
            apiKey: apiKeyLocked ? apiKey : undefined,
          };
      }

      // Replayed for an account since left, it would sign the next user in as
      // the previous one.
      if (!stillCurrent())
        throw markExpectedError(new Error("Signed-in account changed"));

      if (apiKey) {
        if (!user.Id)
          throw markExpectedError(
            new Error("Missing required information for login"),
          );
        const loggedInUser = await seerrTempApi.loginWithApiKey(user.Id);
        return { user: loggedInUser, url: finalUrl, apiKey };
      }

      // An empty password would be a failed Jellyfin login, counted towards the
      // lockout, so the field comes up instead. Once shown, it is sent as typed.
      if (!seerrPassword && !askPassword)
        throw markExpectedError(new Error("Password needed"));

      const loggedInUser = await seerrTempApi.login(
        user.Name,
        seerrPassword || "",
      );
      return { user: loggedInUser, url: finalUrl, apiKey: undefined };
    },
    onSuccess: ({ user: loggedInUser, url, apiKey }) => {
      setSignInFailed(false);
      setSeerrUser(loggedInUser);
      setResolvedUrl(url);
      updateSettings({ seerrServerUrl: url, seerrApiKey: apiKey });
    },
    onError: () => {
      setSignInFailed(true);
      toast.error(t("seerr.failed_to_login"));
    },
    onSettled: () => {
      setSeerrPassword(undefined);
    },
  });

  // Quick Connect needs neither the password nor the key, so the form does not
  // ask for them on a server that has it.
  const { data: quickConnectEnabled } = useQuery({
    queryKey: ["jellyfin", "quickConnectEnabled", api?.basePath],
    queryFn: async () => (api ? isQuickConnectEnabled(api) : false),
    enabled: !!api && !seerrUser,
    staleTime: 5 * 60 * 1000,
  });
  const askPassword = seerrPasswordNeeded(quickConnectEnabled, signInFailed);

  const clearData = () => {
    clearAllSeerrData().finally(() => {
      setSeerrUser(undefined);
      setSeerrPassword(undefined);
      setSeerrApiKeyInput("");
      setSeerrServerUrl("");
      setResolvedUrl(undefined);
    });
  };

  return (
    <View className=''>
      <View>
        {seerrUser ? (
          <>
            <ListGroup title={"Seerr"}>
              <ListItem
                title={t("home.settings.plugins.seerr.total_media_requests")}
                value={seerrUser?.requestCount?.toString()}
              />
              <ListItem
                title={t("home.settings.plugins.seerr.movie_quota_limit")}
                value={
                  seerrUser?.movieQuotaLimit?.toString() ??
                  t("home.settings.plugins.seerr.unlimited")
                }
              />
              <ListItem
                title={t("home.settings.plugins.seerr.movie_quota_days")}
                value={
                  seerrUser?.movieQuotaDays?.toString() ??
                  t("home.settings.plugins.seerr.unlimited")
                }
              />
              <ListItem
                title={t("home.settings.plugins.seerr.tv_quota_limit")}
                value={
                  seerrUser?.tvQuotaLimit?.toString() ??
                  t("home.settings.plugins.seerr.unlimited")
                }
              />
              <ListItem
                title={t("home.settings.plugins.seerr.tv_quota_days")}
                value={
                  seerrUser?.tvQuotaDays?.toString() ??
                  t("home.settings.plugins.seerr.unlimited")
                }
              />
            </ListGroup>

            {/* Only with a plugin URL is the password stored at all. */}
            {pluginSettings?.seerrServerUrl?.value ? (
              <ListGroup
                className='mt-4'
                title={t("home.settings.plugins.seerr.auto_login_title")}
                description={
                  <Text className='text-xs text-neutral-500'>
                    {t("home.settings.plugins.seerr.auto_login_description")}
                  </Text>
                }
              >
                <ListItem
                  title={t("home.settings.plugins.seerr.auto_login_title")}
                >
                  <SettingSwitch
                    value={settings?.autoLoginSeerr !== false}
                    onValueChange={(value) => {
                      updateSettings({ autoLoginSeerr: value });
                      // Opting out also forgets the stored password.
                      const jellyfinUrl = storage.getString("serverUrl");
                      if (!value && jellyfinUrl && user?.Id) {
                        deleteSeerrPassword(jellyfinUrl, user.Id).catch((e) =>
                          writeErrorLog(
                            `Failed to delete Seerr password: ${e}`,
                          ),
                        );
                      }
                    }}
                  />
                </ListItem>
              </ListGroup>
            ) : null}

            <View className='p-4'>
              <Button color='red' onPress={clearData}>
                {t("home.settings.plugins.seerr.reset_seerr_config_button")}
              </Button>
            </View>
          </>
        ) : (
          <View className='flex flex-col rounded-xl overflow-hidden p-4 bg-neutral-900'>
            <View style={{ opacity: urlLocked ? 0.5 : 1 }}>
              <View className='mb-2'>
                <ServerUrlField
                  value={
                    urlLocked
                      ? (settings?.seerrServerUrl ?? "")
                      : seerrServerUrl
                  }
                  onChangeText={(url) => {
                    setSeerrServerUrl(url);
                    // Editing invalidates the previous resolution.
                    setResolvedUrl(undefined);
                  }}
                  onResolved={(url) => setResolvedUrl(url)}
                  probe={seerrProbe}
                  label={t("home.settings.plugins.seerr.server_url")}
                  hint={t("home.settings.plugins.seerr.server_url_hint")}
                  placeholder={t(
                    "home.settings.plugins.seerr.server_url_placeholder",
                  )}
                  editable={!urlLocked && !loginToSeerrMutation.isPending}
                  resolveOptions={resolveOptions}
                />
                {urlLocked && (
                  <Text className='text-xs text-red-600 mt-1'>
                    {t("home.settings.disabled_by_admin")}
                  </Text>
                )}
              </View>
            </View>

            <CustomHeaderSelector
              integrationKey='seerr'
              title={t("custom_headers.title")}
              description={t("custom_headers.integration_description")}
            />
            <View>
              {apiKeyLocked ? (
                <Text className='text-xs opacity-50 mb-2'>
                  {t("home.settings.plugins.seerr.api_key_from_admin", {
                    username: user?.Name,
                  })}
                </Text>
              ) : (
                <>
                  {askPassword ? (
                    <>
                      <Text className='font-bold mb-2'>
                        {t("home.settings.plugins.seerr.password")}
                      </Text>
                      <Input
                        className='border border-neutral-800'
                        autoFocus={true}
                        focusable={true}
                        placeholder={t(
                          "home.settings.plugins.seerr.password_placeholder",
                          { username: user?.Name },
                        )}
                        value={seerrPassword}
                        keyboardType='default'
                        secureTextEntry={true}
                        returnKeyType='done'
                        autoCapitalize='none'
                        textContentType='password'
                        onChangeText={setSeerrPassword}
                        editable={!loginToSeerrMutation.isPending}
                      />
                    </>
                  ) : (
                    <Text className='text-xs opacity-50 mb-2'>
                      {t("home.settings.plugins.seerr.credentials_not_needed")}
                    </Text>
                  )}
                  {askPassword && (
                    <>
                      <Text className='font-bold mb-2 mt-4'>
                        {t("home.settings.plugins.seerr.api_key")}
                      </Text>
                      <Text className='text-xs opacity-50 mb-2'>
                        {t("home.settings.plugins.seerr.api_key_hint")}
                      </Text>
                      <Input
                        className='border border-neutral-800'
                        placeholder={t(
                          "home.settings.plugins.seerr.api_key_placeholder",
                        )}
                        value={seerrApiKeyInput}
                        keyboardType='default'
                        secureTextEntry={true}
                        returnKeyType='done'
                        autoCapitalize='none'
                        autoCorrect={false}
                        onChangeText={setSeerrApiKeyInput}
                        editable={!loginToSeerrMutation.isPending}
                      />
                    </>
                  )}
                </>
              )}
              <Button
                loading={loginToSeerrMutation.isPending}
                disabled={loginToSeerrMutation.isPending}
                color='purple'
                className='h-12 mt-2'
                onPress={() => loginToSeerrMutation.mutate()}
              >
                {apiKeyLocked || seerrApiKeyInput.trim()
                  ? t("home.settings.plugins.seerr.connect_button")
                  : t("home.settings.plugins.seerr.login_button")}
              </Button>
            </View>
          </View>
        )}
      </View>
    </View>
  );
};
