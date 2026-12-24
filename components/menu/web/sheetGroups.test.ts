import { sheetGroups } from "./sheetGroups";

describe("sheetGroups", () => {
  it("leaves out Cancel and puts what deletes last, with the sheet's own indexes", () => {
    const { groups, isQuestion } = sheetGroups({
      options: ["Remove", "Go to movie", "Cancel"],
      destructiveButtonIndex: 0,
      cancelButtonIndex: 2,
    });
    expect(groups.map((g) => g.map(({ index }) => index))).toEqual([[1], [0]]);
    expect(isQuestion).toBe(false);
  });

  it("asks before the one answer that deletes something", () => {
    const { isQuestion } = sheetGroups({
      options: ["Delete", "Cancel"],
      destructiveButtonIndex: 0,
      cancelButtonIndex: 1,
    });
    expect(isQuestion).toBe(true);
  });

  it("marks the choice in use", () => {
    const { groups } = sheetGroups({
      options: ["Newest", "Title"],
      checkedButtonIndex: 1,
    });
    expect(groups[0].map(({ checked }) => checked)).toEqual([false, true]);
  });
});
