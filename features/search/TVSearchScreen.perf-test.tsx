import { act, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { measureRenders } from "reassure";
import { TVSearchScreen } from "@/features/search/TVSearchScreen";
import { apiAtom } from "@/providers/JellyfinProvider";
import { makeItems } from "@/test-utils/baseItems";
import type { makeApi } from "@/test-utils/jellyfinApi";
import { QueryWrapper } from "@/test-utils/queryWrapper";

// The TV's search page, the one search that renders every section of the
// library's results at once. Its field is native on Apple TV: typing calls
// the `onChangeText` the page hands it.
const mockField: { onChangeText?: (e: unknown) => void } = {};
jest.mock("@/modules/tv-search", () => ({
  TvSearchView: ({
    onChangeText,
  }: {
    onChangeText: typeof mockField.onChangeText;
  }) => {
    mockField.onChangeText = onChangeText;
    return null;
  },
}));
jest.mock("expo-router", () => {
  const navigation = {
    setOptions: () => {},
    addListener: () => () => {},
  };
  return {
    ...jest.requireActual("@/test-utils/expoRouter").expoRouterModule,
    useNavigation: () => navigation,
  };
});
jest.mock(
  "@/providers/NetworkStatusProvider",
  () => jest.requireActual("@/test-utils/appProviders").networkStatusModule,
);
jest.mock(
  "@/providers/DownloadProvider",
  () => jest.requireActual("@/test-utils/appProviders").downloadModule,
);
jest.mock("@/hooks/useTVItemActionModal", () => ({
  useTVItemActionModal: () => ({ showItemActions: () => {} }),
}));
jest.mock("@/hooks/useServerVersion", () => ({
  useServerVersion: () => "10.9.0",
}));
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({ seerrApi: undefined }),
}));

const api = getDefaultStore().get(apiAtom) as ReturnType<typeof makeApi>;

const stubServer = () => {
  api.mock.reset();
  api.mock
    .onGet(/\/Items\?/)
    .reply(() => [200, { Items: makeItems(10, "Result") }]);
  api.mock.onGet(/\/Persons/).reply(200, { Items: [] });
  api.mock.onGet(/\/Studios/).reply(200, { Items: [] });
};

const type = async (text: string) => {
  await act(async () => {
    mockField.onChangeText?.({ nativeEvent: { text } });
  });
};

describe("Search Performance", () => {
  beforeEach(() => {
    stubServer();
  });

  test("typing a query debounces, then loads every result section", async () => {
    await measureRenders(<TVSearchScreen />, {
      wrapper: QueryWrapper,
      scenario: async () => {
        for (const text of ["l", "lo", "lor", "lord"]) {
          await type(text);
        }
        await act(async () => {
          jest.advanceTimersByTime(300);
        });
        await screen.findAllByText("Result 0");
      },
    });
  });

  test("refining a query re-renders the loaded results", async () => {
    await measureRenders(<TVSearchScreen />, {
      wrapper: QueryWrapper,
      scenario: async () => {
        await type("lord");
        await act(async () => {
          jest.advanceTimersByTime(300);
        });
        await screen.findAllByText("Result 0");
        for (const text of ["lord ", "lord o", "lord of"]) {
          await type(text);
        }
        await act(async () => {
          jest.advanceTimersByTime(300);
        });
        await screen.findAllByText("Result 0");
      },
    });
  });
});
