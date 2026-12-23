import { render } from "@testing-library/react-native";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { TVAdvancedPage } from "./TVAdvancedPage";

jest.mock(
  "react-native-mmkv",
  () => jest.requireActual("@/test-utils/mmkv").mmkvModule,
);
jest.mock("@/components/BitrateSelector", () => ({
  BITRATES: [{ key: "Max", value: undefined }],
}));
jest.mock("@/utils/atoms/settings", () => ({
  ...jest.requireActual("@/utils/atoms/settings"),
  ...jest.requireActual("@/test-utils/settings").makeSettingsModule(),
}));
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("@/providers/JellyfinProvider", () => ({
  ...jest.requireActual("@/test-utils/jellyfinProvider").jellyfinProviderModule,
  cacheVersionAtom: jest.requireActual("jotai").atom(0),
}));
jest.mock("@/providers/SyncPlayProvider", () => ({
  useSyncPlay: () => ({ available: true }),
}));
jest.mock("@/providers/AudioStorage", () => ({ clearCache: jest.fn() }));
jest.mock("@/hooks/useMediaPreferences", () => ({
  useMediaPreferences: () => ({ cultures: [], updateMediaSettings: jest.fn() }),
}));
jest.mock("@/hooks/useTVOptionModal", () => ({
  useTVOptionModal: () => ({ showOptions: jest.fn() }),
}));
jest.mock(
  "@/hooks/useAppRouter",
  () => jest.requireActual("@/test-utils/stubModules").appRouterModule,
);
jest.mock("@/utils/secureCredentials", () => ({
  getServerCustomHeaders: () => [],
}));
jest.mock("@/utils/topshelf/cache", () => ({
  clearTopShelfCacheSafely: jest.fn(),
}));
jest.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

// What left the everyday sections has to be somewhere.
test.each([
  ["home", "home.settings.appearance.show_hero_carousel"],
  ["player", "home.settings.buffer.cache_mode"],
  ["player", "home.settings.other.skip_recap"],
  ["player", "home.settings.other.confirm_before_stopping_playback"],
  ["player", "home.settings.quality.measure_now"],
  ["languages", "home.settings.audio.set_audio_track"],
  ["languages", "home.settings.subtitles.set_subtitle_track"],
  ["languages", "home.settings.subtitles.subtitle_font"],
  ["languages", "home.settings.subtitles.subtitle_exact_size"],
  ["languages", "home.settings.subtitles.opensubtitles_api_key"],
  ["server", "home.settings.security.inactivity_timeout.title"],
  ["server", "syncplay.ignore_wait"],
  ["server", "home.settings.plugins.wikidata_awards"],
  ["server", "custom_headers.title"],
  ["server", "home.settings.storage.clear_all_cache"],
])("the %s page has %s", async (page, setting) => {
  const { getAllByText } = await render(<TVAdvancedPage page={page} />, {
    wrapper: QueryWrapper,
  });
  expect(getAllByText(setting).length).toBeGreaterThan(0);
});

test("a page that is not there is empty", async () => {
  const { queryByText } = await render(<TVAdvancedPage page='nothing' />, {
    wrapper: QueryWrapper,
  });
  expect(queryByText(/home\.settings/)).toBeNull();
});
