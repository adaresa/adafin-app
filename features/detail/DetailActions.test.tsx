import { fireEvent, render, screen } from "@testing-library/react-native";
import { DownloadControl } from "@/design/components/DownloadControl";
import { DetailActions } from "./DetailActions";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);

describe("The actions row", () => {
  // The glyph was the only target: a tap on the word under it did nothing.
  test("starts a download from its word as well as its glyph", async () => {
    const onDownload = jest.fn();
    await render(
      <DetailActions
        actions={[
          {
            key: "download",
            label: "Download",
            control: (cell) => (
              <DownloadControl status='none' onPress={onDownload} cell={cell} />
            ),
          },
        ]}
      />,
    );

    // Screen readers hear the button's state, not the word again.
    await fireEvent.press(
      screen.getByText("Download", { includeHiddenElements: true }),
    );

    expect(onDownload).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
