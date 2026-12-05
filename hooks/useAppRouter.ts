// expo-router's bundled copy, not "@react-navigation/*": Expo CLI (SDK 58)
// does not redirect those, and a second copy's contexts are never provided.
import { useRouter } from "expo-router";
import { NavigationContext } from "expo-router/react-navigation";
import { useCallback, useContext, useEffect, useMemo, useRef } from "react";
import { useOfflineMode } from "@/providers/OfflineModeProvider";
import { perfNavigation } from "@/utils/perf/trace";

/**
 * useRouter that adds offline=true to object-form navigation in an offline
 * context (string URLs pass through), and drops a push while the source
 * screen is not focused, so rapid taps can't stack duplicate screens.
 */
export function useAppRouter() {
  const router = useRouter();
  const isOffline = useOfflineMode();

  // Undefined outside a navigator (root layout, providers).
  const navigation = useContext(NavigationContext);

  // Android TV can fire onPress twice in one JS batch (react-native-tvos#110,
  // #138), before the push commits, so isFocused() still reads true. Reset on
  // focus.
  const pushInFlightRef = useRef(false);

  useEffect(() => {
    if (!navigation) return;
    return navigation.addListener("focus", () => {
      pushInFlightRef.current = false;
    });
  }, [navigation]);

  const push = useCallback(
    (href: Parameters<typeof router.push>[0]) => {
      // A push blurs the source screen at once in the navigation state: any
      // further push from it is dropped until focus returns.
      if (navigation) {
        if (navigation.isFocused?.() === false || pushInFlightRef.current)
          return;
        pushInFlightRef.current = true;
      }
      perfNavigation(href);
      try {
        if (typeof href === "string") {
          router.push(href as any);
        } else {
          const callerParams = (href.params ?? {}) as Record<string, unknown>;
          const hasExplicitOffline = "offline" in callerParams;
          router.push({
            ...href,
            params: {
              ...(isOffline && !hasExplicitOffline && { offline: "true" }),
              ...callerParams,
            },
          } as any);
        }
      } catch (e) {
        // A push that throws never blurs the screen, so the focus listener
        // would never release the guard.
        pushInFlightRef.current = false;
        throw e;
      }
    },
    [router, isOffline, navigation],
  );

  const replace = useCallback(
    (
      href: Parameters<typeof router.replace>[0],
      options?: Parameters<typeof router.replace>[1],
    ) => {
      if (typeof href === "string") {
        router.replace(href as any, options);
      } else {
        const callerParams = (href.params ?? {}) as Record<string, unknown>;
        const hasExplicitOffline = "offline" in callerParams;
        router.replace(
          {
            ...href,
            params: {
              ...(isOffline && !hasExplicitOffline && { offline: "true" }),
              ...callerParams,
            },
          } as any,
          options,
        );
      }
    },
    [router, isOffline],
  );

  const setParams = useCallback(
    (params: Parameters<typeof router.setParams>[0]) => {
      const callerParams = (params ?? {}) as Record<string, unknown>;
      const hasExplicitOffline = "offline" in callerParams;
      router.setParams({
        ...(isOffline && !hasExplicitOffline && { offline: "true" }),
        ...callerParams,
      });
    },
    [router, isOffline],
  );

  return useMemo(
    () => ({
      ...router,
      push,
      replace,
      setParams,
    }),
    [router, push, replace, setParams],
  );
}

export default useAppRouter;
