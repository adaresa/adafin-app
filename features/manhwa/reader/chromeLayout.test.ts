import { railThumbTop, sliderPage } from "./chromeLayout";

describe("sliderPage", () => {
  test("runs from page 1 at the start to the last page at the end", () => {
    expect(sliderPage(0, 300, 63)).toBe(1);
    expect(sliderPage(300, 300, 63)).toBe(63);
    expect(sliderPage(150, 300, 63)).toBe(32);
  });
  test("clamps a finger past either end", () => {
    expect(sliderPage(-40, 300, 63)).toBe(1);
    expect(sliderPage(900, 300, 63)).toBe(63);
  });
  test("a one-page chapter or an unmeasured track is page 1", () => {
    expect(sliderPage(120, 300, 1)).toBe(1);
    expect(sliderPage(120, 0, 63)).toBe(1);
  });
});

describe("railThumbTop", () => {
  test("keeps the thumb inside the rail", () => {
    expect(railThumbTop(1, 63, 500, 36)).toBe(0);
    expect(railThumbTop(63, 63, 500, 36)).toBe(464);
    expect(railThumbTop(32, 63, 500, 36)).toBe(232);
  });
  test("a single page sits at the top", () => {
    expect(railThumbTop(1, 1, 500, 36)).toBe(0);
  });
});
