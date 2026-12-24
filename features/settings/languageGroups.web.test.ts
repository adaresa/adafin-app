import type { RadioOption } from "@/components/PlatformDropdown";
import { languageGroups } from "./languageGroups.web";

const cultures = [
  ["ab", "abk"],
  ["da", "dan"],
  ["en", "eng"],
  ["fi", "fin"],
  ["ja", "jpn"],
].map(([two, three]) => ({
  TwoLetterISOLanguageName: two,
  ThreeLetterISOLanguageName: three,
}));

const optionsWith = (chosen: string): RadioOption<string>[] =>
  ["none", ...cultures.map((c) => c.ThreeLetterISOLanguageName as string)].map(
    (value) => ({
      type: "radio",
      label: value,
      value,
      selected: value === chosen,
      onPress: () => undefined,
    }),
  );

const valuesOf = (chosen: string) =>
  languageGroups(optionsWith(chosen), cultures).map((group) =>
    group.options.map((option) => option.label),
  );

describe("languageGroups in a browser", () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  beforeAll(() => {
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: { languages: ["da-DK", "da", "en-US"] },
    });
  });
  afterAll(() => {
    if (before) Object.defineProperty(globalThis, "navigator", before);
  });

  it("puts the chosen, the browser's and the common ones first, each once", () => {
    expect(valuesOf("fin")).toEqual([
      ["none", "fin", "dan", "eng", "jpn"],
      ["abk"],
    ]);
  });

  it("keeps a chosen language that is likely anyway in one place", () => {
    expect(valuesOf("eng")).toEqual([
      ["none", "eng", "dan", "jpn"],
      ["abk", "fin"],
    ]);
  });
});
