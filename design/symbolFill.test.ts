import { symbolWeight } from "./symbolFill";

describe("symbolWeight", () => {
  it("gives an iOS .fill symbol the filled font on Android", () => {
    expect(symbolWeight("heart.fill", "android")?.android.name).toBe(
      "MaterialSymbols_400Regular_Filled",
    );
    expect(symbolWeight("checkmark.circle.fill", "android")).toBeDefined();
  });

  it("leaves outlined symbols and iOS as they are", () => {
    expect(symbolWeight("heart", "android")).toBeUndefined();
    expect(symbolWeight("checkmark.circle", "android")).toBeUndefined();
    expect(symbolWeight(undefined, "android")).toBeUndefined();
    expect(symbolWeight("heart.fill", "ios")).toBeUndefined();
  });
});
