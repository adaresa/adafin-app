import type { Href } from "expo-router";
import type { TideIconName } from "@/design/components/TideIcon";

export interface SettingsSection {
  href: Href & string;
  /** A translation key. */
  title: string;
  icon: TideIconName;
}

/** The settings of a browser, down the side of every page of them. */
export const SETTINGS_SECTIONS: SettingsSection[] = [
  { href: "/settings", title: "adafin.shell.account", icon: "person" },
  {
    href: "/settings/playback-controls/page",
    title: "home.settings.playback_controls.title",
    icon: "playback",
  },
  {
    href: "/settings/audio-subtitles/page",
    title: "home.settings.audio_subtitles.title",
    icon: "subtitles",
  },
  {
    href: "/settings/advanced/page",
    title: "home.settings.advanced.title",
    icon: "advanced",
  },
  {
    href: "/settings/about/page",
    title: "adafin.about.title",
    icon: "about",
  },
];

/** The pages under a section, and the page each was opened from. */
const PARENTS: Record<string, string> = {
  "/settings/segment-skip/page": "/settings/playback-controls/page",
  "/settings/hide-libraries/page": "/settings/advanced/page",
  "/sessions": "/settings/advanced/page",
  "/settings/about/licenses": "/settings/about/page",
  "/settings/about/license": "/settings/about/licenses",
};

export const parentOf = (path: string): string | undefined => PARENTS[path];

/**
 * The section a page belongs to. None for a page the browser leaves out: the
 * phone's own (downloads, saved accounts, gestures), and the setup of plugins,
 * which a browser reaches through the server.
 */
export const sectionOf = (path: string): SettingsSection | undefined => {
  let page: string | undefined = path;
  while (page && PARENTS[page]) page = PARENTS[page];
  return SETTINGS_SECTIONS.find(({ href }) => href === page);
};
