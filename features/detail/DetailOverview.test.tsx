import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DetailOverview } from "./DetailOverview";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const lines = [
  "One two three four ",
  "five six seven eight ",
  "nine ten ",
  "x",
];
const body = lines.join("");

const measure = (count: number) =>
  act(() => {
    fireEvent(
      screen.getAllByText(body, { includeHiddenElements: true })[0],
      "textLayout",
      {
        nativeEvent: {
          lines: lines
            .slice(0, count)
            .map((text) => ({ text, width: text.length * 10 })),
        },
      },
    );
  });

test("a long overview ends in more, and a tap anywhere on it opens the rest", async () => {
  await render(<DetailOverview text={body} />);
  await measure(4);
  const overview = screen.getByRole("button", { name: body });
  expect(overview.props.accessibilityHint).toBe("item_card.show_more");
  expect(screen.getByText("adafin.detail.more")).toBeTruthy();
  await fireEvent.press(overview);
  expect(screen.getByText("adafin.detail.less")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: body }).props.accessibilityHint,
  ).toBe("item_card.show_less");
});

test("a short overview is plain text", async () => {
  await render(<DetailOverview text={body} />);
  expect(screen.queryByRole("button")).toBeNull();
});
