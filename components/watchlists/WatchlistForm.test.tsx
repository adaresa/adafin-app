import { fireEvent, render, screen } from "@testing-library/react-native";
import { useWatchlistForm, WatchlistForm } from "./WatchlistForm";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));

const submit = jest.fn();
let form: ReturnType<typeof useWatchlistForm>;

function Form() {
  form = useWatchlistForm();
  return (
    <WatchlistForm
      form={form}
      onSubmit={submit}
      pending={false}
      submitLabel='create'
    />
  );
}

test("a watchlist needs a name before it can be created", async () => {
  await render(<Form />);
  await fireEvent.press(screen.getByText("create"));
  expect(submit).not.toHaveBeenCalled();

  await fireEvent.changeText(
    screen.getByLabelText("watchlists.name_label"),
    "Rainy days",
  );
  await fireEvent.press(screen.getByText("create"));
  expect(submit).toHaveBeenCalledTimes(1);
});

test("the choices say which one is picked, and change it", async () => {
  await render(<Form />);
  const movies = () =>
    screen.getByRole("button", { name: "watchlists.movies_only" });
  expect(movies().props.accessibilityState.selected).toBe(false);

  await fireEvent.press(movies());
  await fireEvent.press(screen.getByText("watchlists.sort_name"));
  expect(movies().props.accessibilityState.selected).toBe(true);
  expect(form).toMatchObject({
    allowedItemType: "Movie",
    defaultSortOrder: "name",
  });
});
