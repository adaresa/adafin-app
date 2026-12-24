import { placeMenu } from "./placeMenu";

const window = { width: 1000, height: 800 };
const button = (left: number, top: number) => ({
  left,
  top,
  right: left + 100,
  bottom: top + 40,
});

describe("placeMenu", () => {
  it("opens below the button, in line with its left side", () => {
    expect(
      placeMenu(button(200, 100), { width: 240, height: 300 }, window),
    ).toEqual({ top: 146, left: 200, maxHeight: 646 });
  });

  it("opens above when only that side has the room", () => {
    const place = placeMenu(
      button(200, 700),
      { width: 240, height: 300 },
      window,
    );
    expect(place.top).toBe(394);
  });

  it("lines up with the button's right side at the window's edge", () => {
    const place = placeMenu(
      button(880, 100),
      { width: 240, height: 300 },
      window,
    );
    expect(place.left).toBe(740);
  });

  it("ends where the button ends when asked to", () => {
    const place = placeMenu(
      button(500, 100),
      { width: 240, height: 300 },
      window,
      true,
    );
    expect(place.left).toBe(360);
  });

  it("puts its corner at the pointer", () => {
    const point = { left: 300, top: 300, right: 300, bottom: 300 };
    expect(placeMenu(point, { width: 240, height: 300 }, window)).toMatchObject(
      { top: 300, left: 300 },
    );
  });

  it("scrolls inside the window when it is longer than both sides", () => {
    const place = placeMenu(
      button(200, 300),
      { width: 240, height: 5000 },
      window,
    );
    expect(place).toMatchObject({ top: 346, maxHeight: 446 });
  });
});
