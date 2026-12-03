/**
 * The app's session providers around a flow test's screen, as
 * `app/_layout.tsx` stacks them, with what the flow does not use left out.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react-native";
import { Provider as JotaiProvider, useAtomValue } from "jotai";
import type { ReactElement, ReactNode } from "react";
import { useAdaFinSession } from "@/hooks/useAdaFinSession";
import { JellyfinProvider, useJellyfin } from "@/providers/JellyfinProvider";
import { NetworkStatusProvider } from "@/providers/NetworkStatusProvider";
import { WebSocketProvider } from "@/providers/WebSocketProvider";
import { apiAtom } from "@/utils/atoms/api";
import { store } from "@/utils/store";
import { type SignedIn, startSignedIn } from "./session";

/** A query client like the app's, without retries: a flow fails on the first error. */
export const flowQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Number.POSITIVE_INFINITY },
      mutations: { retry: false, gcTime: Number.POSITIVE_INFINITY },
    },
  });

export const Providers = ({
  client,
  children,
}: {
  client: QueryClient;
  children: ReactNode;
}) => (
  <JotaiProvider store={store}>
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  </JotaiProvider>
);

export interface SignedInShell {
  /** Whether the tabs layout would show the Read tab. */
  readTabVisible: boolean;
}

/**
 * What the tabs layout mounts for a signed-in session (`useAdaFinSession`):
 * the capability refresh and the manhwa session.
 */
const SignedInShellProbe = ({ shell }: { shell: SignedInShell }) => {
  shell.readTabVisible = useAdaFinSession();
  return null;
};

const SignedInShell = ({ shell }: { shell: SignedInShell }) =>
  useAtomValue(apiAtom)?.accessToken ? (
    <SignedInShellProbe shell={shell} />
  ) : null;

/**
 * Renders `screen` inside the Jellyfin provider, with the signed-in shell
 * mounted beside it once there is a session. Returns the provider's handle.
 */
export const renderWithSession = async (screen: ReactElement | null = null) => {
  const handle: { current?: ReturnType<typeof useJellyfin> } = {};
  const shell: SignedInShell = { readTabVisible: false };
  const Handle = () => {
    handle.current = useJellyfin();
    return null;
  };
  const client = flowQueryClient();
  const view = await render(
    <Providers client={client}>
      <JellyfinProvider>
        <NetworkStatusProvider>
          <WebSocketProvider>
            <Handle />
            <SignedInShell shell={shell} />
            {screen}
          </WebSocketProvider>
        </NetworkStatusProvider>
      </JellyfinProvider>
    </Providers>,
  );
  await waitFor(() => expect(handle.current).toBeDefined());
  return {
    view,
    client,
    shell,
    jellyfin: () => handle.current as ReturnType<typeof useJellyfin>,
  };
};

/**
 * Starts the app signed in (`startSignedIn`) and renders `screen` as the tabs
 * layout would: inside the providers, with the signed-in shell mounted.
 * Call `end` in `afterEach` or `afterAll` to sign out on the server.
 */
export const renderSignedIn = async (
  screen: ReactElement,
  account?: Parameters<typeof startSignedIn>[0],
) => {
  const session = await startSignedIn(account);
  const rendered = await renderWithSession(screen);
  return {
    ...rendered,
    session: session as SignedIn,
    end: async () => {
      await rendered.view.unmount();
      await session.end();
    },
  };
};
