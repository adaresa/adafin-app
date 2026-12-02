import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
// i18n starts in the stored app language, which it reads from storage.
import i18n, { APP_LANGUAGES } from "./i18n";

type Catalogue = Record<string, unknown>;

const readCatalogue = (file: string): Catalogue =>
  JSON.parse(readFileSync(path.join(__dirname, "translations", file), "utf8"));

const flatten = (catalogue: Catalogue, prefix = ""): [string, string][] =>
  Object.entries(catalogue).flatMap(([key, value]) =>
    typeof value === "object" && value !== null
      ? flatten(value as Catalogue, `${prefix}${key}.`)
      : [[`${prefix}${key}`, String(value)] as [string, string]],
  );

const english = new Map(flatten(readCatalogue("en.json")));

describe("i18n", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  // i18n.ts lists its catalogues one by one: a file it never lists is never
  // shown.
  it("loads every catalogue in translations/", () => {
    const source = readFileSync(path.join(__dirname, "i18n.ts"), "utf8");
    const imported = [
      ...source.matchAll(/require\("\.\/translations\/([\w-]+)\.json"\)/g),
    ].map((match) => match[1]);
    const catalogues = readdirSync(path.join(__dirname, "translations"))
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.replace(/\.json$/, ""));

    expect(imported.sort()).toEqual(catalogues.sort());
  });

  it("offers only languages it has a catalogue for", async () => {
    for (const { value } of APP_LANGUAGES) {
      await i18n.changeLanguage(value);
      expect(i18n.hasResourceBundle(value, "translation")).toBe(true);
    }
  });

  it("translates synchronously right after the module loads", () => {
    let fresh: typeof i18n | undefined;
    jest.isolateModules(() => {
      fresh = require("./i18n").default;
    });
    const [key, value] = [...english.entries()][0];

    expect(fresh?.isInitialized).toBe(true);
    expect(fresh?.t(key)).toBe(value);
  });

  it("falls back to English for a language it has no catalogue for", async () => {
    const [key, value] = [...english.entries()][0];

    await expect(i18n.changeLanguage("xx")).resolves.toBeDefined();

    expect(i18n.t(key)).toBe(value);
  });
});
