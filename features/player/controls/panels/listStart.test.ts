import { listStart } from "./listStart";

describe("listStart", () => {
  it("draws every row of a list that may fit the panel", () => {
    expect(
      listStart({ index: 2, count: 6, rowHeight: 48, windowHeight: 800 }),
    ).toEqual({ initialNumToRender: 6, contentOffset: { x: 0, y: 96 } });
  });

  it("starts a longer list at the row", () => {
    expect(
      listStart({ index: 40, count: 90, rowHeight: 48, windowHeight: 800 }),
    ).toEqual({ initialScrollIndex: 40 });
  });

  it("starts at the top when no row is the current one", () => {
    expect(
      listStart({ index: -1, count: 2, rowHeight: 48, windowHeight: 800 }),
    ).toEqual({ initialNumToRender: 2, contentOffset: { x: 0, y: 0 } });
  });
});
