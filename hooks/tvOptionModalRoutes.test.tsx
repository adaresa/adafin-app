// The option panel over real routes and the real push guard: a row that opens
// another page did nothing, because the page under the panel was not in front
// yet when it pushed.
import { Stack } from "expo-router";
import {
  act,
  fireEvent,
  renderRouter,
  screen,
} from "expo-router/testing-library";
import { Provider } from "jotai";
import { Text } from "react-native";
import TVOptionModal from "@/app/(auth)/tv-option-modal";
import { TVSheetTiming } from "@/constants/TVSheet";
import useRouter from "@/hooks/useAppRouter";
import { useTVOptionModal } from "@/hooks/useTVOptionModal";
import { store } from "@/utils/store";

jest.mock("expo-router", () => jest.requireActual("expo-router/build/index"));
jest.unmock("@/hooks/useAppRouter");
jest.mock("@/providers/OfflineModeProvider", () => ({
  useOfflineMode: () => false,
}));
jest.mock("@/hooks/useTVBackPress", () => ({ useTVBackPress: () => {} }));
jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/constants/TVTypography", () => ({
  useScaledTVTypography: () => ({ title: 40, heading: 30, body: 20 }),
}));

function Film() {
  const router = useRouter();
  const { showOptions } = useTVOptionModal();
  const more = (again: boolean) =>
    showOptions({
      title: "More",
      options: [{ label: "Go to show", value: "show", selected: false }],
      // Both ways in use: a push of the page's own, and another panel through
      // the very hook that opened this one.
      onSelect: () => (again ? more(false) : router.push("/show" as never)),
      deferApplyUntilDismissed: true,
    });
  return (
    <>
      <Text onPress={() => more(false)}>More</Text>
      <Text onPress={() => more(true)}>More twice</Text>
    </>
  );
}

const settle = () =>
  act(async () => {
    jest.advanceTimersByTime(TVSheetTiming.contentDelayMs + 50);
  });

const start = async () => {
  await renderRouter(
    {
      _layout: () => (
        <Provider store={store}>
          <Stack />
        </Provider>
      ),
      index: Film,
      show: () => <Text>The show</Text>,
      "(auth)/tv-option-modal": TVOptionModal,
    },
    { initialUrl: "/" },
  );
};

const choose = async () => {
  await settle();
  await fireEvent.press(screen.getByText("Go to show"));
  await settle();
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test("a row opens its page after the panel has closed", async () => {
  await start();
  await fireEvent.press(screen.getByText("More"));
  await choose();
  expect(screen).toHavePathname("/show");
});

test("a row can open another panel", async () => {
  await start();
  await fireEvent.press(screen.getByText("More twice"));
  await choose();
  expect(screen).toHavePathname("/tv-option-modal");
  await choose();
  expect(screen).toHavePathname("/show");
});
