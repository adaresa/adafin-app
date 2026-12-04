import type { Api } from "@jellyfin/sdk";
import type { UserDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useEffect, useRef } from "react";
import { SeerrApi, type useSeerr } from "@/features/seerr/useSeerr";
import { userAtom } from "@/utils/atoms/api";
import type { Settings } from "@/utils/atoms/settings";
import { getIntegrationHeaders } from "@/utils/customHeaders";
import { signInWithQuickConnect } from "@/utils/seerrQuickConnect";
import { signInToSeerrWithApiKey } from "@/utils/seerrSignInAtLogin";
import { store } from "@/utils/store";

type SeerrState = ReturnType<typeof useSeerr>;

/**
 * Passwordless Seerr sign-in when the plugin hands out an admin API key, which
 * also covers Quick Connect and OIDC Jellyfin logins (no password exists).
 * Seerr's own Quick Connect goes first: no secret is stored and the session is
 * an ordinary one; the key is the fallback, since every device then holds an
 * admin credential. One attempt per server+user per app run, so a failing
 * server cannot loop.
 */
export function useSeerrApiKeySignIn(
  api: Api | null,
  user: UserDto | null,
  settings: Settings | null | undefined,
  seerrUser: SeerrState["seerrUser"],
  setSeerrUser: SeerrState["setSeerrUser"],
) {
  const seerrAutoConnectAttempt = useRef<string | null>(null);
  useEffect(() => {
    if (!user?.Id) {
      // So the next login may connect again.
      seerrAutoConnectAttempt.current = null;
      return;
    }
    const serverUrl = settings?.seerrServerUrl;
    const apiKey = settings?.seerrApiKey;
    // Without a key the launch sign-in is SeerrAutoLogin's; both running Quick
    // Connect for the same user would race to open a session.
    if (!serverUrl || !apiKey || seerrUser) return;
    const attemptKey = `${serverUrl}:${user.Id}`;
    if (seerrAutoConnectAttempt.current === attemptKey) return;
    seerrAutoConnectAttempt.current = attemptKey;

    const userId = user.Id;
    // Three round trips is long enough to switch account, and the Seerr
    // session belongs to whoever approved the code.
    const stillCurrent = () => store.get(userAtom)?.Id === userId;
    const seerr = new SeerrApi(
      serverUrl,
      getIntegrationHeaders("seerr"),
      apiKey,
    );
    void signInToSeerrWithApiKey({
      quickConnect: async () =>
        api ? signInWithQuickConnect(seerr, api, stillCurrent) : undefined,
      loginWithApiKey: () => seerr.loginWithApiKey(userId),
      forget: () => seerr.forget(),
      stillCurrent,
      signedIn: setSeerrUser,
    });
  }, [
    api,
    user?.Id,
    settings?.seerrServerUrl,
    settings?.seerrApiKey,
    seerrUser,
    setSeerrUser,
  ]);
}
