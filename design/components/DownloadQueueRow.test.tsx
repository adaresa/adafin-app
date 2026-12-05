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
});
