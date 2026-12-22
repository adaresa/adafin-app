import { fireEvent, render, screen } from "@testing-library/react-native";
import { FilterChoices } from "./FilterSheet";
import { NO_FILTERS } from "./titleQuery";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => true,
}));

test("a tap changes its own filter, and Clear puts back both", async () => {
  const onChange = jest.fn();
  const chosen = { ...NO_FILTERS, language: "ko" as const };
  await render(
    <FilterChoices filters={chosen} onChange={onChange} onClose={() => {}} />,
  );
  await fireEvent.press(screen.getByText("adafin.search.filter.period.2010"));
  expect(onChange).toHaveBeenLastCalledWith({ period: "2010", language: "ko" });
  await fireEvent.press(screen.getByText("adafin.search.filter.clear"));
  expect(onChange).toHaveBeenLastCalledWith(NO_FILTERS);
});
