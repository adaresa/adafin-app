import { fireEvent, render, screen } from "@testing-library/react-native";
import { Platform } from "react-native";
import { SearchField } from "./SearchField";

afterEach(() => jest.restoreAllMocks());

describe("A search field", () => {
  test("on Android, clears with its own button once there is text", async () => {
    jest.replaceProperty(Platform, "OS", "android");
    const onChangeText = jest.fn();
    const { rerender } = await render(
      <SearchField value='' onChangeText={onChangeText} placeholder='Find' />,
    );
    expect(screen.queryByLabelText("adafin.search.clear")).toBeNull();

    await rerender(
      <SearchField
        value='moon'
        onChangeText={onChangeText}
        placeholder='Find'
      />,
    );
    await fireEvent.press(screen.getByLabelText("adafin.search.clear"));
    expect(onChangeText).toHaveBeenCalledWith("");
  });

  test("on iOS, leaves clearing to the system's button", async () => {
    jest.replaceProperty(Platform, "OS", "ios");
    await render(
      <SearchField value='moon' onChangeText={() => {}} placeholder='Find' />,
    );
    expect(screen.queryByLabelText("adafin.search.clear")).toBeNull();
  });
});
