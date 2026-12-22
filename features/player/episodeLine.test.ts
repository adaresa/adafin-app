import type { TFunction } from "i18next";
import { Platform } from "react-native";
import { episodeLine } from "./episodeLine";

const t = ((_key: string, { season, episode }: Record<string, number>) =>
  `S${season} · E${episode}`) as unknown as TFunction;
const item = {
  SeriesName: "The Beverly Hillbillies",
  ParentIndexNumber: 1,
  IndexNumber: 5,
};

test("a phone leads with the episode, a TV with the show", () => {
  expect(episodeLine(t, item)).toBe("S1 · E5 · The Beverly Hillbillies");
  const tv = jest.spyOn(Platform, "isTV", "get").mockReturnValue(true);
  expect(episodeLine(t, item)).toBe("The Beverly Hillbillies · S1E5");
  tv.mockRestore();
});

test("leaves out what is not known", () => {
  expect(episodeLine(t, { SeriesName: "The Lucy Show" })).toBe("The Lucy Show");
});
