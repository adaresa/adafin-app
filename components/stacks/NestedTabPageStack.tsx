import { Stack } from "expo-router";
import type { TFunction } from "i18next";
import type { ComponentProps } from "react";
import { Platform } from "react-native";
import { HeaderGradient } from "@/components/common/HeaderGradient";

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
};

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
  headerStyle: { backgroundColor: "#171717" },
  headerTintColor: "white",
  contentStyle: { backgroundColor: "#171717" },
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
