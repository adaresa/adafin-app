import { useAtomValue } from "jotai";
import { useEffect, useRef } from "react";
import { seerrLapsesAtom } from "@/features/seerr/SeerrApi";
import { SeerrApi, useSeerr } from "@/features/seerr/useSeerr";
import { apiAtom, userAtom } from "@/providers/JellyfinProvider";
import { useSettings } from "@/utils/atoms/settings";
import { capabilitySeerrUrlAtom } from "@/utils/capabilities/atoms";
import { getIntegrationHeaders } from "@/utils/customHeaders";
import { writeInfoLog, writeToLog } from "@/utils/log";
import { storage } from "@/utils/mmkv";
import { deleteSeerrPassword, getSeerrPassword } from "@/utils/seerrPassword";
import { signInWithQuickConnect } from "@/utils/seerrQuickConnect";
import {
  handOverSeerrSession,
  seerrSignInsAtLoginAtom,
} from "@/utils/seerrSignInAtLogin";
import { store } from "@/utils/store";

/** A session that ends sooner than this would end again: no second sign-in. */
const LASTING_SESSION_MS = 60_000;

// Signs in to Seerr on launch, only when the server URL is admin-chosen (the
// plugin or the server's capabilities); a URL the user typed is left alone.
export const SeerrAutoLogin: React.FC = () => {
  const { settings, pluginSettings } = useSettings();
  const user = useAtomValue(userAtom);
  const api = useAtomValue(apiAtom);
  const { seerrUser, setSeerrUser } = useSeerr();

  // One attempt per app run, so a failure never becomes a retry loop.
  const attempted = useRef(false);
  // But a browser's session can end while its tab stays open (`seerrLapsesAtom`).
  const attemptedAt = useRef(0);
  const lapses = useAtomValue(seerrLapsesAtom);
  const seenLapses = useRef(lapses);

  const capabilityUrl = useAtomValue(capabilitySeerrUrlAtom);
  const pluginUrl = pluginSettings?.seerrServerUrl?.value ?? capabilityUrl;
  const serverUrl = settings?.seerrServerUrl;
  const enabled = settings?.autoLoginSeerr !== false;
  // With an API key, JellyfinProvider's passwordless sign-in owns this.
  const apiKey = settings?.seerrApiKey;
  const username = user?.Name;
  const userId = user?.Id;
  const signingIn = useAtomValue(seerrSignInsAtLoginAtom);

  useEffect(() => {
    if (seenLapses.current !== lapses) {
      seenLapses.current = lapses;
      if (Date.now() - attemptedAt.current > LASTING_SESSION_MS)
        attempted.current = false;
    }
    if (attempted.current) return;
    if (!enabled || apiKey || !pluginUrl || !serverUrl || !username || !userId)
      return;
    // A password sign-in in progress signs this user in itself.
    if (signingIn.has(userId)) return;
    // Quick Connect needs the api, and Quick Connect or OIDC users have no
    // stored password, so the one attempt waits for it.
    if (!api) return;
    if (seerrUser) return;

    const jellyfinUrl = storage.getString("serverUrl");
    if (!jellyfinUrl) return;

    attempted.current = true;
    attemptedAt.current = Date.now();

    (async () => {
      try {
        // No test() first: it toasts, and this runs unprompted at launch.
        const seerr = new SeerrApi(serverUrl, getIntegrationHeaders("seerr"));

        const stillCurrent = () => store.get(userAtom)?.Id === userId;
        const handOver = {
          stillCurrent,
          forget: () => seerr.forget(),
          signedIn: setSeerrUser,
        };

        // Quick Connect first; once it works the stored password goes, as
        // nothing else would remove a password that still works.
        const quickConnected = await signInWithQuickConnect(
          seerr,
          api,
          stillCurrent,
        );
        if (quickConnected) {
          if (!handOverSeerrSession(quickConnected, handOver)) return;
          await deleteSeerrPassword(jellyfinUrl, userId).catch((e) =>
            writeToLog(
              "WARN",
              `Could not drop the stored Seerr password: ${e}`,
            ),
          );
          writeInfoLog("Seerr signed in with Quick Connect");
          return;
        }

        const password = await getSeerrPassword(jellyfinUrl, userId);
        if (!password) return;
        // The previous user's password would sign the next one in as them.
        if (!stillCurrent()) return;

        if (
          handOverSeerrSession(await seerr.login(username, password), handOver)
        ) {
          writeInfoLog("Seerr auto-login succeeded");
        }
      } catch (e) {
        // Silent, and WARN: the response interceptor already logs a server
        // failure as an error.
        writeToLog(
          "WARN",
          `Seerr auto-login failed: ${e instanceof Error ? e.message : e}`,
        );
      }
    })();
  }, [
    api,
    enabled,
    apiKey,
    pluginUrl,
    serverUrl,
    username,
    userId,
    seerrUser,
    setSeerrUser,
    signingIn,
    lapses,
  ]);

  return null;
};
