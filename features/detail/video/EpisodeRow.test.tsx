import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Alert, type AlertButton } from "react-native";
import { showActionSheetWithOptions } from "@/test-utils/actionSheet";
import { EpisodeRow } from "./EpisodeRow";

const mockSheet = jest.mocked(
  showActionSheetWithOptions as jest.Mock<
    void,
    [{ options: string[] }, (index?: number) => void | Promise<void>]
  >,
);
const mockMark = jest.fn(
  async (_items: BaseItemDto[], _played: boolean) => true,
);

jest.mock("@/hooks/useMarkAsPlayed", () => ({
  useMarkAsPlayed: () => async () => true,
  useMarkItemsPlayed: () => mockMark,
}));
jest.mock("@/hooks/useFavorite", () => ({
  useFavorite: () => ({ isFavorite: false, toggleFavorite: () => {} }),
}));
jest.mock("@/providers/DownloadProvider", () => ({
  useDownload: () => ({
    deleteFile: () => {},
    getDownloadedItemById: () => undefined,
  }),
}));
jest.mock(
  "@/providers/OfflineModeProvider",
  () => jest.requireActual("@/test-utils/stubModules").onlineModule,
);
jest.mock(
  "@/utils/atoms/api",
  () => jest.requireActual("@/test-utils/jellyfinProvider").apiAtomsModule,
);
jest.mock("./VideoDownload", () => ({ VideoDownloadControl: () => null }));
jest.mock("@/design/components/UnitRow", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    UnitRow: ({ onLongPress }: { onLongPress: () => void }) => (
      <Text onLongPress={onLongPress}>row</Text>
    ),
  };
});

const episode = (number: number): BaseItemDto => ({
  Id: `e${number}`,
  Name: `Episode ${number}`,
  Type: "Episode",
  ParentIndexNumber: 1,
  IndexNumber: number,
});
const show = [episode(1), episode(2), episode(3)];
const MARK_EARLIER = "adafin.detail.mark_earlier";

const openSheet = async (item: BaseItemDto, offline = false) => {
  await render(
    <EpisodeRow episode={item} allEpisodes={show} offline={offline} />,
  );
  await fireEvent(screen.getByText("row"), "longPress");
  const [{ options }, answer] = mockSheet.mock.calls[0];
  return { options, answer };
};

describe("an episode's long press", () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  beforeEach(() => {
    mockSheet.mockReset();
    mockMark.mockClear();
    alert.mockClear();
  });

  const confirm = async () => {
    const buttons = alert.mock.calls[0][2] as AlertButton[];
    await act(async () =>
      buttons.find((button) => button.style !== "cancel")?.onPress?.(),
    );
  };

  test("marks the episodes before it, once confirmed", async () => {
    const { options, answer } = await openSheet(show[2]);
    await answer(options.indexOf(MARK_EARLIER));
    expect(alert).toHaveBeenCalledTimes(1);
    expect(mockMark).not.toHaveBeenCalled();

    await confirm();
    expect(mockMark).toHaveBeenCalledWith([show[0], show[1]], true);
    expect(alert).toHaveBeenCalledTimes(1);
  });

  test("says when the server did not take them", async () => {
    mockMark.mockResolvedValueOnce(false);
    const { options, answer } = await openSheet(show[2]);
    await answer(options.indexOf(MARK_EARLIER));
    await confirm();

    expect(alert).toHaveBeenLastCalledWith(
      "adafin.detail.mark_earlier_failed_title",
      "adafin.detail.mark_earlier_failed_message",
    );
  });

  test("does not offer it on the first episode, or offline", async () => {
    expect((await openSheet(show[0])).options).not.toContain(MARK_EARLIER);
    mockSheet.mockReset();
    screen.unmount();
    expect((await openSheet(show[2], true)).options).not.toContain(
      MARK_EARLIER,
    );
  });
});
