import { readerAction, readerScroll } from "./readerKeys";

const key = (name: string, held: Partial<KeyboardEvent> = {}) =>
  ({
    key: name,
    shiftKey: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    repeat: false,
    ...held,
  }) as KeyboardEvent;

test("letters work with caps lock on, and + without Shift", () => {
  expect(readerAction(key("f"))).toBe("fullScreen");
  expect(readerAction(key("F"))).toBe("fullScreen");
  expect(readerAction(key("="))).toBe("wider");
});

test("the browser's own shortcuts are left alone", () => {
  expect(readerAction(key("c", { ctrlKey: true }))).toBeUndefined();
  expect(readerAction(key("+", { metaKey: true }))).toBeUndefined();
  expect(readerAction(key("ArrowLeft", { altKey: true }))).toBeUndefined();
  expect(readerScroll(key("ArrowUp", { metaKey: true }))).toBeUndefined();
});

test("a held arrow turns one chapter, but keeps scrolling", () => {
  expect(readerAction(key("ArrowRight", { repeat: true }))).toBeUndefined();
  expect(readerScroll(key("ArrowDown", { repeat: true }))).toBeGreaterThan(0);
});

test("Shift and Space scroll back up", () => {
  expect(readerScroll(key(" "))).toBeGreaterThan(0);
  expect(readerScroll(key(" ", { shiftKey: true }))).toBeLessThan(0);
});
