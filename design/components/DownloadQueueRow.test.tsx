import { fireEvent, render, screen } from "@testing-library/react-native";
import type { CardModel } from "@/utils/media/cardModel";
import { DownloadQueueRow } from "./DownloadQueueRow";

jest.mock("react-native-reanimated", () => ({
  ...jest.requireActual("@/test-utils/reanimated").reanimatedModule,
  useReducedMotion: () => false,
  __esModule: true,
}));

const card: CardModel = {
  id: "video:item-1",
  kind: "episode",
  mediaKind: "show",
  mediaLabel: "",
  title: "Show",
  poster: { aspect: 2 / 3, fit: "fill" },
  wide: { aspect: 16 / 9, fit: "fill" },
  badges: { newCount: 0, downloaded: false, finished: false },
  accessibilityLabel: "Show",
};

describe("DownloadQueueRow", () => {
  // Only the 44 pt glyph took a long press, so a press on the row did nothing.
  it("opens the row's menu on a long press anywhere on the row", async () => {
    const onLongPress = jest.fn();
    await render(
      <DownloadQueueRow
        card={card}
        detail='S1 E1'
        meta='40%'
        download={{ status: "downloading", progress: 0.4, onLongPress }}
      />,
    );

    fireEvent(screen.getByTestId("download-queue-row"), "longPress");
    expect(onLongPress).toHaveBeenCalledTimes(1);
  });

  it("lists a group's downloads on a tap, each with its own cancel", async () => {
    const onToggle = jest.fn();
    const onCancel = jest.fn();
    const group = {
      expanded: false,
      onToggle,
      showHint: "Lists each queued download",
      hideHint: "Hides the list",
      items: [
        { key: "a", label: "S2 E7", cancelLabel: "Cancel download", onCancel },
        { key: "b", label: "S2 E8", cancelLabel: "Cancel download", onCancel },
      ],
    };
    const props = {
      card,
      detail: "S2 E7–E8",
      meta: "2 queued",
      download: { status: "queued" as const, progress: 0 },
    };
    const { rerender } = await render(
      <DownloadQueueRow {...props} group={group} />,
    );
    expect(screen.queryByText("S2 E8")).toBeNull();
    fireEvent.press(screen.getByTestId("download-queue-row"));
    expect(onToggle).toHaveBeenCalledTimes(1);

    await rerender(
      <DownloadQueueRow {...props} group={{ ...group, expanded: true }} />,
    );
    expect(
      screen.getByTestId("download-queue-row").props.accessibilityState,
    ).toEqual({ expanded: true });
    fireEvent.press(screen.getByLabelText("Cancel download, S2 E8"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
