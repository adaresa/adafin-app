import type { CardData } from "./CardData";
import { cardModelOf } from "./cardModelOf";

const card = (extra: Partial<CardData> = {}) =>
  ({ id: "a", title: "Night Watch", ...extra }) as CardData;

it("shows how far a started video is, with its line of text", () => {
  const model = cardModelOf(card({ progress: 0.4, subtitle: "20 min left" }));
  expect(model.progress).toEqual({ fraction: 0.4, left: "20 min left" });
});

it("keeps the text of a card that was not started, and leaves out what is missing", () => {
  expect(cardModelOf(card({ subtitle: "2024" })).progress).toEqual({
    fraction: 0,
    left: "2024",
  });
  const bare = cardModelOf(card());
  expect(bare.progress).toBeUndefined();
  expect(bare.accessibilityLabel).toBe("Night Watch");
  expect(bare.route).toBeUndefined();
});

it("counts a show's unwatched episodes, unless the card has its own badge", () => {
  const badges = (extra: Partial<CardData>) => cardModelOf(card(extra)).badges;
  expect(badges({}).newCount).toBe(0);
  expect(badges({ unplayedCount: 0 }).newCount).toBe(0);
  expect(badges({ unplayedCount: 12 })).toMatchObject({
    newCount: 1,
    newLabel: "12",
  });
  expect(badges({ unplayedCount: 1200 }).newLabel).toBe("1k+");
  expect(badges({ unplayedCount: 12, badgeLabel: "2 saved" }).newLabel).toBe(
    "2 saved",
  );
});
