import { QueryClient } from "@tanstack/react-query";
import { cachedPlayItem } from "./cachedPlayItem";

const full = { Id: "film", MediaSources: [{ Id: "source" }] };
const light = { Id: "film" };

const clientWith = (entries: [unknown[], unknown, number?][]): QueryClient => {
  const client = new QueryClient();
  for (const [key, data, updatedAt] of entries) {
    client.setQueryData(key, data, { updatedAt });
  }
  return client;
};

describe("cachedPlayItem", () => {
  it("hands the player the full item the page fetched", () => {
    const client = clientWith([
      [["item", "film", ["Overview"]], light],
      [["item", "film", []], full],
    ]);
    expect(cachedPlayItem(client, "film")).toBe(full);
  });

  it("leaves the light page item to the player's own fetch", () => {
    const client = clientWith([[["item", "film", ["Overview"]], light]]);
    expect(cachedPlayItem(client, "film")).toBeUndefined();
  });

  it("refetches an item older than the page's staleTime", () => {
    const client = clientWith([
      [["item", "film", []], full, Date.now() - 61 * 1000],
    ]);
    expect(cachedPlayItem(client, "film")).toBeUndefined();
  });

  it("refetches an item someone invalidated", async () => {
    const client = clientWith([[["item", "film", []], full]]);
    await client.invalidateQueries({
      queryKey: ["item", "film"],
      refetchType: "none",
    });
    expect(cachedPlayItem(client, "film")).toBeUndefined();
  });

  it("never takes another item's data or the item's people", () => {
    const client = clientWith([
      [["item", "film", "people"], [{ Id: "film" }]],
      [["item", "other", []], { ...full, Id: "other" }],
    ]);
    expect(cachedPlayItem(client, "film")).toBeUndefined();
  });
});
