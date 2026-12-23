import { render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { WatchedIndicator } from "./WatchedIndicator";

beforeEach(() => jest.spyOn(Platform, "isTV", "get").mockReturnValue(true));
afterEach(() => jest.restoreAllMocks());

test("on the TV a show with episodes left has no count on its poster", async () => {
  await render(
    <WatchedIndicator
      item={{ Type: "Series", UserData: { UnplayedItemCount: 43 } as never }}
    />,
  );
  expect(screen.toJSON()).toBeNull();
});
