import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

let mockSystemField = true;
jest.mock("./systemSearchField", () => ({
  get USES_SYSTEM_SEARCH_FIELD() {
    return mockSystemField;
  },
}));
jest.mock("react-native-screens/experimental", () => {
  const { View } = jest.requireActual("react-native");
  return {
    ScrollViewMarker: (props: object) => <View testID='marker' {...props} />,
  };
});

import { SharpTop } from "./SharpTop";

const page = (
  <SharpTop>
    <Text>page</Text>
  </SharpTop>
);

test("iOS 26 draws no blur over the page's title", async () => {
  mockSystemField = true;
  await render(page);
  expect(screen.getByTestId("marker").props.scrollEdgeEffects).toEqual({
    top: "hidden",
  });
  expect(screen.getByText("page")).toBeTruthy();
});

test("other phones get the page alone", async () => {
  mockSystemField = false;
  await render(page);
  expect(screen.queryByTestId("marker")).toBeNull();
  expect(screen.getByText("page")).toBeTruthy();
});
