import { fireEvent, render, screen } from "@testing-library/react-native";
import { getDefaultStore } from "jotai";
import { StyleSheet, Text } from "react-native";
import type { SharedValue } from "react-native-reanimated";
import { apiAtom, userAtom } from "@/utils/atoms/api";
import { StatusBackdrop, scrollEndGap, TabRootHeader } from "./TabRootHeader";

const mockPush = jest.fn();

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ push: mockPush }),
}));

const store = getDefaultStore();

beforeEach(() => {
  store.set(apiAtom, { basePath: "https://media.example.com" } as never);
  store.set(userAtom, {
    Id: "user-1",
    PrimaryImageTag: "tag-1",
  } as never);
});

describe("A tab root's header", () => {
  test("carries the title, then the screen's buttons, then the account last", async () => {
    await render(
      <TabRootHeader
        title='Downloads'
        actions={<Text accessibilityRole='button'>More</Text>}
      />,
    );

    expect(screen.getByRole("header", { name: "Downloads" })).toBeTruthy();
    const buttons = screen.getAllByRole("button");
    expect(buttons.at(-1)?.props.accessibilityLabel).toBe(
      "adafin.shell.account",
    );
    expect(screen.getByText("More")).toBeTruthy();

    await fireEvent.press(screen.getByLabelText("adafin.shell.account"));
    expect(mockPush).toHaveBeenCalledWith("/account");
  });

  test("shows the Adafin mark when there is no title (Home)", async () => {
    await render(<TabRootHeader />);

    expect(screen.getByLabelText("Adafin")).toBeTruthy();
    expect(screen.queryByRole("header")).toBeNull();
  });

  test("keeps the person glyph when the profile picture fails", async () => {
    await render(<TabRootHeader title='Watch' />);

    const picture = screen.getByTestId("account-button-picture");
    await fireEvent(picture, "error");

    expect(screen.queryByTestId("account-button-picture")).toBeNull();
    expect(screen.getByLabelText("adafin.shell.account")).toBeTruthy();
  });
});

describe("The status bar over a hero", () => {
  const shadeAt = async (scrolled: number, from?: number) => {
    const scrollY = { value: 0 } as SharedValue<number>;
    const backdrop = () => <StatusBackdrop scrollY={scrollY} from={from} />;
    const { rerender } = await render(backdrop());
    scrollY.value = scrolled;
    await rerender(backdrop());
    const shade = screen.queryByTestId("status-shade", {
      includeHiddenElements: true,
    });
    return shade && StyleSheet.flatten(shade.props.style).opacity;
  };

  // The hero's own scrim scrolls away and left the clock on a white cover.
  test("keeps a shade behind the clock from the first bit of scroll", async () => {
    expect(await shadeAt(0, 220)).toBe(0);
    expect(await shadeAt(40, 220)).toBe(1);
    expect(await shadeAt(100, 220)).toBe(1);
  });

  // Home came back from "You're offline" at its top with the header still faded.
  test("a new page starts at the top, wherever the last one was left", async () => {
    const scrollY = { value: 40 } as SharedValue<number>;
    await render(<StatusBackdrop scrollY={scrollY} from={220} />);
    expect(scrollY.value).toBe(0);
  });

  test("has none on a tab without a hero", async () => {
    expect(await shadeAt(100)).toBeNull();
  });
});

describe("How far a page is from its end", () => {
  test("counts down as the page scrolls and reaches zero at the end", () => {
    expect(scrollEndGap(2000, 800, 0)).toBe(1200);
    expect(scrollEndGap(2000, 800, 1150)).toBe(50);
    expect(scrollEndGap(2000, 800, 1200)).toBe(0);
  });

  test("goes below zero while the page is pulled past its end", () => {
    expect(scrollEndGap(2000, 800, 1240)).toBe(-40);
  });

  test("a pull to refresh leaves it where it was", () => {
    expect(scrollEndGap(2000, 800, -90)).toBe(1200);
    expect(scrollEndGap(500, 800, -90)).toBe(0);
  });

  test("a page shorter than its view rests at its end", () => {
    expect(scrollEndGap(500, 800, 0)).toBe(0);
    expect(scrollEndGap(500, 800, 30)).toBe(-30);
  });
});
