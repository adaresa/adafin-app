// Spec for app/(auth)/tv-request-modal.tsx. It lives here because Expo Router
// turns every file under app/ into a route.
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Provider } from "jotai";
import TVRequestModalPage from "@/app/(auth)/tv-request-modal";
import { MediaType } from "@/features/seerr/types";
import { QueryWrapper } from "@/test-utils/queryWrapper";
import { tvRequestModalAtom } from "@/utils/atoms/tvRequestModal";
import { store } from "@/utils/store";

jest.mock("@/providers/JellyfinProvider", () =>
  jest.requireActual("@/test-utils/realSessionAtoms"),
);
jest.mock("@/hooks/useAppRouter", () => ({
  __esModule: true,
  default: () => ({ back: jest.fn(), push: jest.fn() }),
}));
const mockApi = { service: jest.fn(), serviceDetails: jest.fn() };
const mockRequestMedia = jest.fn(async () => {});
jest.mock("@/features/seerr/useSeerr", () => ({
  useSeerr: () => ({
    seerrApi: mockApi,
    seerrUser: { id: 7, permissions: 0 },
    requestMedia: mockRequestMedia,
  }),
}));

const open = () => {
  store.set(tvRequestModalAtom, {
    requestBody: { mediaId: 42, mediaType: MediaType.MOVIE },
    title: "Sintel",
    id: 42,
    mediaType: MediaType.MOVIE,
    onRequested: jest.fn(),
  });
  return render(
    <Provider store={store}>
      <QueryWrapper>
        <TVRequestModalPage />
      </QueryWrapper>
    </Provider>,
  );
};
const ask = () => screen.getByLabelText("seerr.request_button");
const sent = () => mockRequestMedia.mock.calls.at(-1)?.at(1);

beforeEach(() => jest.clearAllMocks());

test("can ask while the server's choices are still on their way", async () => {
  mockApi.service.mockReturnValue(new Promise(() => {}));
  await open();
  await fireEvent.press(ask());
  expect(sent()).toMatchObject({ mediaId: 42 });
});

test("asks without choices where Seerr has no server to choose from", async () => {
  mockApi.service.mockResolvedValue([]);
  await open();
  await act(async () => {});
  await fireEvent.press(ask());
  expect(sent()).toMatchObject({ mediaId: 42 });
  expect(screen.queryByText("seerr.advanced")).toBeNull();
});

test("offers the server's profiles and folders, and sends its defaults", async () => {
  mockApi.service.mockResolvedValue([{ id: 3, isDefault: true, is4k: false }]);
  mockApi.serviceDetails.mockResolvedValue({
    server: { activeProfileId: 2, activeDirectory: "/films", activeTags: [] },
    profiles: [{ id: 2, name: "HD" }],
    rootFolders: [{ id: 1, path: "/films", freeSpace: 1 }],
    tags: [],
  });
  await open();
  expect(await screen.findByText("HD")).toBeTruthy();
  await fireEvent.press(ask());
  expect(sent()).toMatchObject({
    serverId: 3,
    profileId: 2,
    rootFolder: "/films",
  });
});
