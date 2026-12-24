import { Stack } from "expo-router";
import type { TFunction } from "i18next";
import { type ComponentProps, useMemo } from "react";
import { Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { barTitleOptions } from "@/components/common/BarTitle";
import { HeaderGradient } from "@/components/common/HeaderGradient";
import { sheetCloseOptions } from "@/components/common/SheetCloseButton";
import { tide } from "@/design/colors";
import {
  FLOATING_BAR_BOTTOM_GAP,
  FLOATING_BAR_HEIGHT,
} from "@/features/shell/floatingTabBarLayout";
import { stackHeaderOptions } from "@/features/shell/stackHeader";

type ICommonScreenOptions = ComponentProps<typeof Stack.Screen>["options"];

// Native back button only: a custom `headerLeft` just to go back knocks headers out of alignment.
// `scrollEdgeEffects.top` is hidden: iOS 26 blurs under the bar of inset-adjusted scroll views,
// defeating the transparent headers; the `headerBackground` scrim gives the readability instead.
export const stackScreenOptions: ICommonScreenOptions = {
  headerTintColor: "white",
  headerBackButtonDisplayMode: "minimal",
  scrollEdgeEffects: { top: "hidden" },
  headerBackground:
    Platform.OS === "ios" ? () => <HeaderGradient /> : undefined,
  ...stackHeaderOptions,
};

type StackScreenOptions = ComponentProps<typeof Stack>["screenOptions"];
type StackOptions = Exclude<
  StackScreenOptions,
  undefined | ((...args: never[]) => unknown)
>;

/**
 * A phone tab's stack options. On Android the floating tab bar sits over the
 * tab: its root (`index`) runs under it and clears it itself, as on iOS; a
 * page pushed above it ends where the bar begins, since upstream pages only
 * clear the system's inset. A tab whose root doesn't clear the bar (More,
 * which has no button in it) passes `rootUnderBar: false`.
 */
export function useTabStackScreenOptions({
  rootUnderBar = true,
}: {
  rootUnderBar?: boolean;
} = {}): StackScreenOptions {
  const { bottom } = useSafeAreaInsets();
  return useMemo(() => {
    if (Platform.OS !== "android" || Platform.isTV) return stackScreenOptions;
    const base = stackScreenOptions as StackOptions;
    const pushed: StackOptions = {
      ...base,
      contentStyle: {
        paddingBottom: bottom + FLOATING_BAR_BOTTOM_GAP + FLOATING_BAR_HEIGHT,
      },
    };
    if (!rootUnderBar) return pushed;
    return ({ route }: { route: { name: string } }) =>
      route.name === "index" ? base : pushed;
  }, [bottom, rootUnderBar]);
}

export const commonScreenOptions: ICommonScreenOptions = {
  title: "",
  headerShown: !Platform.isTV,
  headerTransparent: Platform.OS === "ios",
  headerShadowVisible: false,
  headerBlurEffect: "none",
};

const routes = [
  "persons/[personId]",
  "studios/[studioId]",
  "items/page",
  "series/[id]",
  "music/album/[albumId]",
  "music/artist/[artistId]",
  "music/playlist/[playlistId]",
  // Opens from library series pages too; an undeclared screen is titled with its route name.
  "seerr/page",
  "seerr/person/[personId]",
  "seerr/company/[companyId]",
  "seerr/genre/[genreId]",
  "watchlists/[watchlistId]",
];

export const nestedTabPageScreenOptions: Record<string, ICommonScreenOptions> =
  Object.fromEntries(routes.map((route) => [route, commonScreenOptions]));

const watchlistSheetOptions: ICommonScreenOptions = {
  presentation: "modal",
  headerShown: !Platform.isTV,
  headerStyle: { backgroundColor: tide.sheet },
  headerShadowVisible: false,
  headerBackground: undefined,
  headerTintColor: tide.text,
  ...sheetCloseOptions,
  ...barTitleOptions,
  contentStyle: { backgroundColor: tide.sheet },
};

// In the shared group with the watchlist, so they open over the asking tab instead of switching.
export const watchlistSheetScreenOptions = (
  t: TFunction,
): Record<string, ICommonScreenOptions> => ({
  "watchlists/create": {
    ...watchlistSheetOptions,
    title: t("watchlists.create_title"),
  },
  "watchlists/edit/[watchlistId]": {
    ...watchlistSheetOptions,
    title: t("watchlists.edit_title"),
  },
});
