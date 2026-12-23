// Spec for app/(auth)/tv-option-modal.tsx and the hook that opens it. It lives
// here rather than next to the page because Expo Router turns every file under
// app/ into a route.
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react-native";
import { Provider } from "jotai";
import { Pressable, Text } from "react-native";
import TVOptionModal from "@/app/(auth)/tv-option-modal";
import { TVSheetTiming } from "@/constants/TVSheet";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { tvOptionModalAtom } from "@/utils/atoms/tvOptionModal";
import { store } from "@/utils/store";

/** What reached the router and the caller, in order. */
const mockCalls: string[] = [];
const mockRouter = {
  back: jest.fn(() => {
    mockCalls.push("back");
  }),
  push: jest.fn(),
};
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => mockRouter,
}));
/** The sheet's back and menu handler, as it last handed it over. */
let mockBackPress: () => boolean | null | undefined = () => false;
jest.mock("@/hooks/useTVBackPress", () => ({
  useTVBackPress: (handler: () => boolean | null | undefined) => {
    mockBackPress = handler;
  },
}));
// The real scale reads the settings atom, which loads the whole settings UI.
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ title: 40, heading: 30 }),
}));
/** How many times one press fires onPress, to stand for a remote that fires twice. */
let mockSelectFires = 1;
// The real row pulls the TV focus animation and, through it, the whole
// provider tree. The sheet only needs something to press.
const MockOptionRow = (props: { label: string; onPress: () => void }) => (
  <Pressable
    onPress={() => {
      for (let fire = 0; fire < mockSelectFires; fire++) props.onPress();
    }}
  >
    <Text>{props.label}</Text>
  </Pressable>
);
jest.mock("@/components/tv/TVOptionRow", () => ({
  TV_OPTION_ROW_HEIGHT: 46,
  TVOptionRow: (props: { label: string; onPress: () => void }) =>
    MockOptionRow(props),
}));

const openSheet = async (
  deferApplyUntilDismissed: boolean,
  onSelect = (value: string) => {
    mockCalls.push(`select ${value}`);
  },
) => {
  const { result } = await renderHook(() => useTVOptionModal());
  await act(async () => {
    result.current.showOptions({
      title: "Audio",
      options: [
        { label: "English", value: "eng", selected: true },
        { label: "French", value: "fre", selected: false },
      ],
      onSelect,
      deferApplyUntilDismissed,
    });
  });
  // The app reads its atoms from this store, through the provider at its root.
  await render(
    <Provider store={store}>
      <TVOptionModal />
    </Provider>,
  );
  // The rows mount once the sheet has laid out.
  await act(async () => {
    jest.advanceTimersByTime(TVSheetTiming.contentDelayMs);
  });
};

/** What the router does with the sheet's route after `back`. */
const leave = async () => {
  await screen.unmount();
  await act(async () => {
    jest.runAllTimers();
  });
};

describe("TV option sheet", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    mockCalls.length = 0;
    mockSelectFires = 1;
  });
  afterEach(() => jest.useRealTimers());

  // A choice that navigates (the player's audio or quality switch while
  // transcoding) fired while the sheet is the active route would be
  // swallowed, so the sheet closes first and the choice lands once it is gone.
  // With real routes: tvOptionModalRoutes.test.tsx.
  test("applies a navigating choice once the sheet is gone", async () => {
    await openSheet(true);

    await fireEvent.press(screen.getByText("French"));
    expect(mockCalls).toEqual(["back"]);

    await leave();
    expect(mockCalls).toEqual(["back", "select fre"]);
  });

  // State-only callers (detail page, filters, settings) re-render while the
  // sheet is still up, so TV focus does not jump after it closes.
  test("applies a state-only choice before closing", async () => {
    await openSheet(false);

    await fireEvent.press(screen.getByText("French"));
    expect(mockCalls).toEqual(["select fre", "back"]);
  });

  // One remote select on Android TV can fire onPress twice in the same JS
  // batch (react-native-tvos#110/#138, see useAppRouter). A second
  // router.back() would pop the screen under the sheet as well.
  test("closes and applies once when one select fires twice", async () => {
    mockSelectFires = 2;
    await openSheet(true);

    await fireEvent.press(screen.getByText("French"));
    await leave();
    expect(mockCalls).toEqual(["back", "select fre"]);
  });

  test("closes and applies once when one select fires twice on a state-only sheet", async () => {
    mockSelectFires = 2;
    await openSheet(false);

    await fireEvent.press(screen.getByText("French"));
    expect(mockCalls).toEqual(["select fre", "back"]);
  });

  // The back and menu press closes through the same guard as a choice.
  test("closes once when back follows a choice", async () => {
    await openSheet(false);

    await fireEvent.press(screen.getByText("French"));
    await act(async () => {
      mockBackPress();
    });
    expect(mockCalls).toEqual(["select fre", "back"]);
  });

  test("closes once when back fires twice", async () => {
    await openSheet(false);

    await act(async () => {
      mockBackPress();
      mockBackPress();
    });
    expect(mockCalls).toEqual(["back"]);
  });

  // The guard is spent before the choice runs: a choice that throws must still
  // close the sheet, or it stays open and ignores every press, back included.
  test("still closes when the choice throws", async () => {
    await openSheet(false, () => {
      throw new Error("choice failed");
    });

    await expect(fireEvent.press(screen.getByText("French"))).rejects.toThrow(
      "choice failed",
    );
    expect(mockCalls).toEqual(["back"]);
  });

  // The player's More menu: its qualities open in the panel that is already up.
  test("opens a row's own page in place, and back returns to the first", async () => {
    const { result } = await renderHook(() => useTVOptionModal());
    await act(async () => {
      result.current.showOptions({
        title: "More",
        options: [
          {
            label: "Quality",
            value: "quality",
            selected: false,
            page: {
              title: "Quality",
              options: [{ label: "8 Mb/s", value: 8, selected: false }],
              onSelect: (value) => {
                mockCalls.push(`quality ${value}`);
              },
            },
          },
          { label: "Speed", value: "speed", selected: false },
        ],
        onSelect: () => {
          mockCalls.push("more");
        },
      });
    });
    await render(
      <Provider store={store}>
        <TVOptionModal />
      </Provider>,
    );
    await act(async () => {
      jest.advanceTimersByTime(TVSheetTiming.contentDelayMs);
    });

    await fireEvent.press(screen.getAllByText("Quality")[0]);
    expect(screen.getByText("8 Mb/s")).toBeTruthy();
    expect(mockCalls).toEqual([]);

    await act(async () => {
      mockBackPress();
    });
    expect(screen.queryByText("8 Mb/s")).toBeNull();
    expect(mockCalls).toEqual([]);

    await fireEvent.press(screen.getByText("Quality"));
    await fireEvent.press(screen.getByText("8 Mb/s"));
    expect(mockCalls).toEqual(["quality 8", "back"]);
  });

  const page = {
    title: "Cancel this request?",
    options: [{ label: "Cancel it", value: "yes", selected: false }],
    onSelect: () => {},
  };
  const leadsOn = { label: "Cancel", value: "no", selected: false, page };
  const acts = { label: "Watched", value: "watched", selected: false };
  test.each([
    ["one row that leads on opens where it leads", [leadsOn], page.title],
    ["one row that acts is still asked", [acts], "Low Tide"],
    ["several rows are a panel", [acts, leadsOn], "Low Tide"],
  ])("%s", async (_case, options, title) => {
    const { result } = await renderHook(() => useTVOptionModal());
    await act(async () =>
      result.current.showOptions({
        title: "Low Tide",
        options,
        onSelect: () => {},
      }),
    );
    expect(store.get(tvOptionModalAtom)?.title).toBe(title);
  });
});
