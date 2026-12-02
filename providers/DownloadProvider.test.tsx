jest.mock("@/modules", () => ({
  BackgroundDownloader: {
    addStartedListener: () => ({ remove: () => {} }),
    addProgressListener: () => ({ remove: () => {} }),
    addCompleteListener: () => ({ remove: () => {} }),
    addErrorListener: () => ({ remove: () => {} }),
    setLiveActivityEnabled: () => {},
    getActiveDownloads: async () => [],
  },
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { createStore, Provider as JotaiProvider } from "jotai";
import type { ReactNode } from "react";
import { Text } from "react-native";
import {
  DownloadProvider,
  processesAtom,
  useDownload,
} from "@/providers/DownloadProvider";
import type { JobStatus } from "@/providers/Downloads/types";

// Adafin (M15): a video download's progress events replace `processes` twice
// a second. Every `useDownload()` consumer re-rendered on each one, the tab
// screens that stay mounted among them, and an idle app with a download
// running kept the JS thread saturated.

const job = (progress: number) =>
  ({
    id: "item-1",
    status: "downloading",
    progress,
    item: { Id: "item-1", Name: "Episode" },
  }) as unknown as JobStatus;

const renders = { actions: 0, progress: 0 };

/** Uses the provider for its functions only, as Home does. */
const ActionsOnly = () => {
  const { startBackgroundDownload } = useDownload();
  renders.actions += 1;
  return <Text>{typeof startBackgroundDownload}</Text>;
};

/** Shows the progress, as the Downloads screen does. */
const ShowsProgress = () => {
  const { processes } = useDownload();
  renders.progress += 1;
  return <Text>{`progress ${processes[0]?.progress ?? "none"}`}</Text>;
};

const setup = async () => {
  const store = createStore();
  const queryClient = new QueryClient();
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <JotaiProvider store={store}>
      <QueryClientProvider client={queryClient}>
        <DownloadProvider>{children}</DownloadProvider>
      </QueryClientProvider>
    </JotaiProvider>
  );
  await render(
    <>
      <ActionsOnly />
      <ShowsProgress />
    </>,
    { wrapper: Wrapper },
  );
  return store;
};

beforeEach(() => {
  renders.actions = 0;
  renders.progress = 0;
});

test("a progress update re-renders only the consumers that read processes", async () => {
  const store = await setup();
  await screen.findByText("progress none");
  // The provider reads the downloads a tick after mounting.
  await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
  const before = { ...renders };

  await act(() => store.set(processesAtom, [job(10)]));
  await screen.findByText("progress 10");
  await act(() => store.set(processesAtom, [job(20)]));
  await screen.findByText("progress 20");

  expect(renders.actions).toBe(before.actions);
  expect(renders.progress).toBeGreaterThan(before.progress);
});

test("the provider's functions keep their identity across progress updates", async () => {
  const seen = new Set<unknown>();
  const Probe = () => {
    const { startBackgroundDownload, processes } = useDownload();
    seen.add(startBackgroundDownload);
    return <Text>{`jobs ${processes.length}`}</Text>;
  };
  const store = createStore();
  const queryClient = new QueryClient();
  await render(
    <JotaiProvider store={store}>
      <QueryClientProvider client={queryClient}>
        <DownloadProvider>
          <Probe />
        </DownloadProvider>
      </QueryClientProvider>
    </JotaiProvider>,
  );
  await screen.findByText("jobs 0");
  await act(() => store.set(processesAtom, [job(5)]));
  await screen.findByText("jobs 1");
  expect(seen.size).toBe(1);
});
