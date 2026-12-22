import { renderHook } from "@testing-library/react-native";
import { tide } from "@/design/colors";
import { showActionSheetWithOptions } from "@/test-utils/actionSheet";
import { useActionSheet } from "./useActionSheet";

// Android phones draw the sheet themselves: ActionSheetHost.test.tsx.
describe("useActionSheet", () => {
  beforeEach(() => showActionSheetWithOptions.mockClear());

  // The library's own sheet is white, with near-black text, in any mode.
  test("opens dark, whatever mode the phone is in", async () => {
    const { result } = await renderHook(() => useActionSheet());
    const callback = () => {};

    result.current.showActionSheetWithOptions(
      { options: ["Cancel"] },
      callback,
    );

    expect(showActionSheetWithOptions).toHaveBeenCalledWith(
      expect.objectContaining({
        options: ["Cancel"],
        userInterfaceStyle: "dark",
        textStyle: { color: tide.text },
        containerStyle: { backgroundColor: tide.surface2 },
      }),
      callback,
    );
  });
});
