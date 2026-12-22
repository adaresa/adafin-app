import { act, fireEvent, render, screen } from "@testing-library/react-native";
import type { PropsWithChildren } from "react";
import { BackHandler } from "react-native";
import type { OptionGroup } from "@/components/PlatformDropdown";
import { MenuSheet } from "./MenuSheet";

jest.mock("@/components/common/SheetContent", () => ({
  SheetScrollView: ({ children }: PropsWithChildren) => children,
}));

const pick = jest.fn();
const onClose = jest.fn();
const radios = (...labels: string[]) =>
  labels.map((label, index) => ({
    type: "radio" as const,
    label,
    value: label,
    selected: index === 0,
    onPress: () => pick(label),
  }));
const more: OptionGroup[] = [
  { options: [{ type: "action", label: "Trailer", onPress: () => pick("t") }] },
  { title: "Quality", options: radios("Auto", "8 Mb/s") },
  { title: "Audio", options: radios("English", "Danish") },
];

beforeEach(() => {
  pick.mockClear();
  onClose.mockClear();
});

// Every quality, audio and subtitle choice stood in one long list.
test("shows what a group is set to, and its choices one tap in", async () => {
  await render(<MenuSheet title='More' groups={more} onClose={onClose} />);
  expect(screen.getByText("Trailer")).toBeTruthy();
  expect(screen.getByLabelText("Quality: Auto")).toBeTruthy();
  expect(screen.queryByText("8 Mb/s")).toBeNull();

  await fireEvent.press(screen.getByText("Quality"));
  expect(screen.queryByText("Trailer")).toBeNull();
  await fireEvent.press(screen.getByText("8 Mb/s"));
  expect(pick).toHaveBeenCalledWith("8 Mb/s");
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("back leaves the choices for the menu, not for the page", async () => {
  const add = jest.spyOn(BackHandler, "addEventListener");
  await render(<MenuSheet title='More' groups={more} onClose={onClose} />);
  await fireEvent.press(screen.getByText("Audio"));

  let handled: boolean | null | undefined;
  await act(async () => {
    handled = add.mock.calls.at(-1)?.[1]({} as never);
  });
  expect(handled).toBe(true);
  expect(screen.getByText("Trailer")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  add.mockRestore();
});

test("a menu of one group shows its choices at once", async () => {
  await render(
    <MenuSheet
      groups={[{ title: "Seasons", options: radios("Season 1", "Season 2") }]}
      onClose={onClose}
    />,
  );
  expect(screen.getByText("Seasons")).toBeTruthy();
  expect(screen.getByRole("radio", { name: "Season 1" })).toBeChecked();
  expect(screen.getByRole("radio", { name: "Season 2" })).not.toBeChecked();
});

// The sheet's content is a snapshot, so the switch never moved.
test("a switch moves when tapped and leaves the menu open", async () => {
  const onToggle = jest.fn();
  await render(
    <MenuSheet
      groups={[
        { options: [{ type: "toggle", label: "4K", value: false, onToggle }] },
      ]}
      onClose={onClose}
    />,
  );
  await fireEvent.press(screen.getByText("4K"));
  expect(onToggle).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("switch", { name: "4K" })).toBeChecked();
  expect(onClose).not.toHaveBeenCalled();
});
