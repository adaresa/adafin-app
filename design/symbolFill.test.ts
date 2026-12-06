import { symbolWeight } from "./symbolFill";
import { symbolWeight as androidWeight } from "./symbolFill.android";

describe("symbolWeight", () => {
  it("gives an iOS .fill symbol the filled font on Android", () => {
    expect(androidWeight("heart.fill")).toMatchObject({
      android: { name: "MaterialSymbols_400Regular_Filled" },
    });
    expect(androidWeight("checkmark.circle.fill")).toBeDefined();
  });

  it("leaves outlined symbols as they are", () => {
    expect(androidWeight("heart")).toBeUndefined();
    expect(androidWeight("checkmark.circle")).toBeUndefined();
    expect(androidWeight(undefined)).toBeUndefined();
  });

  it("asks nothing of other platforms", () => {
    expect(symbolWeight("heart.fill")).toBeUndefined();
  });
});
