import { matchingItems } from "./matchingItems";

const item = (label: string) => ({
  key: label,
  label,
  onSelect: () => undefined,
});
const groups = [
  [item("Old French"), item("Română")],
  [],
  [item("French"), item("Irish")],
];
const found = (search: string) =>
  matchingItems(groups, search).map((group) => group.map(({ label }) => label));

describe("matchingItems", () => {
  it("shows every group that has rows without a search", () => {
    expect(found(" ")).toEqual([
      ["Old French", "Română"],
      ["French", "Irish"],
    ]);
  });
  it("puts rows that begin with the text first", () => {
    expect(found("fre")).toEqual([["French", "Old French"]]);
  });
  it("ignores accents", () => {
    expect(found("romana")).toEqual([["Română"]]);
  });
  it("is empty when nothing matches", () => {
    expect(found("xyz")).toEqual([]);
  });
});
