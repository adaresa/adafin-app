import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { useDetailRefresh } from "./useDetailRefresh";

const renderRefresh = async (offline: boolean) => {
  const client = new QueryClient({
    defaultOptions: { queries: { gcTime: Number.POSITIVE_INFINITY } },
  });
  client.setQueryData(["item", "a", ["fields"]], {});
  client.setQueryData(["item", "b", ["fields"]], {});
  const { result } = await renderHook(
    () => useDetailRefresh([["item", "a"]], offline),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    },
  );
  return { client, result };
};

describe("useDetailRefresh", () => {
  test("a pull asks again for the page's own queries only", async () => {
    const { client, result } = await renderRefresh(false);

    await act(async () => result.current?.props.onRefresh());

    expect(client.getQueryState(["item", "a", ["fields"]])?.isInvalidated).toBe(
      true,
    );
    expect(client.getQueryState(["item", "b", ["fields"]])?.isInvalidated).toBe(
      false,
    );
    expect(result.current?.props.refreshing).toBe(false);
  });

  test("offline there is nothing to pull for", async () => {
    const { result } = await renderRefresh(true);

    expect(result.current).toBeUndefined();
  });
});
