import { onlineManager } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { MusicArtwork } from "./MusicArtwork";

jest.mock(
  "react-native-reanimated",
  () => jest.requireActual("@/test-utils/reanimated").reanimatedModule,
);
let mockImage: { onError?: () => void } | null = null;
let mockDrawn: string[] = [];
jest.mock("./ArtworkImage", () => ({
  ArtworkImage: (props: { source: { uri: string }; onError?: () => void }) => {
    mockImage = props;
    mockDrawn.push(props.source.uri);
    return null;
  },
}));
jest.mock("@/design/useReduceMotion", () => ({ useReduceMotion: () => true }));
jest.mock("@/design/components/TideIcon", () => {
  const { Text } = jest.requireActual("react-native");
  return { TideIcon: ({ name }: { name: string }) => <Text>{name}</Text> };
});

const standIn = () =>
  screen.queryByText("music", { includeHiddenElements: true });

test("a cover that does not load gives way to the stand-in, until the next one", async () => {
  await render(<MusicArtwork size={42} kind='track' uri='https://a/1' />);
  expect(standIn()).toBeNull();

  await act(async () => mockImage?.onError?.());
  expect(standIn()).not.toBeNull();

  await screen.rerender(
    <MusicArtwork size={42} kind='track' uri='https://a/2' />,
  );
  expect(standIn()).toBeNull();
});

test("a cover is tried again when the connection returns", async () => {
  await render(<MusicArtwork size={42} kind='track' uri='https://a/1' />);
  await act(async () => {
    onlineManager.setOnline(false);
    mockImage?.onError?.();
  });
  expect(standIn()).not.toBeNull();

  await act(async () => onlineManager.setOnline(true));
  expect(standIn()).toBeNull();
});

// Now playing opened on an empty square while the mini player had the cover.
test("the small cover is drawn under the large one", async () => {
  mockDrawn = [];
  await render(
    <MusicArtwork
      size={300}
      kind='track'
      uri='https://a/large'
      previewUri='https://a/small'
    />,
  );
  expect(mockDrawn).toEqual(["https://a/small", "https://a/large"]);
});
