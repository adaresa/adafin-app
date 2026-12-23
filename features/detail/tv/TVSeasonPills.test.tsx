import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { TVSeasonPills } from "./TVSeasonPills";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);

const seasons = [1, 2, 3].map((index) => ({
  Id: `s${index}`,
  IndexNumber: index,
  Name: `Season ${index}`,
}));
const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const setUp = async () => {
  const onSelect = jest.fn();
  await render(
    <TVSeasonPills
      seasons={seasons}
      selected={seasons[0]}
      onSelect={onSelect}
    />,
  );
  const [first, second, third] = screen.getAllByRole("button");
  return { onSelect, first, second, third };
};

test("the season the remote rests on is shown, one it passes is not", async () => {
  const { onSelect, second, third } = await setUp();
  await fireEvent(second, "focus");
  await wait(200);
  await fireEvent(second, "blur");
  await fireEvent(third, "focus");
  await wait(1000);
  expect(onSelect.mock.calls).toEqual([[seasons[2]]]);
});

test("OK shows a season at once, and only once", async () => {
  const { onSelect, first, second } = await setUp();
  await fireEvent(first, "focus");
  await wait(1000);
  expect(onSelect).not.toHaveBeenCalled();
  await fireEvent(second, "focus");
  await fireEvent.press(second);
  await wait(1000);
  expect(onSelect.mock.calls).toEqual([[seasons[1]]]);
});
