import { playerCommand } from "./playerKeys";

const press = (key: string, more: object = {}) =>
  playerCommand({
    key,
    repeat: false,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    on: "BODY",
    inMenu: false,
    ...more,
  });

test("the usual keys of a video page", () => {
  expect(press(" ")).toBe("togglePlay");
  expect(press("ArrowRight")).toBe("forward");
  expect(press("F")).toBe("fullScreen");
  expect(press("4")).toEqual({ tenth: 4 });
  expect(press("q")).toBeNull();
});

test("leaves the browser its own shortcuts", () => {
  expect(press("f", { ctrlKey: true })).toBeNull();
  expect(press("l", { metaKey: true })).toBeNull();
});

test("a focused control keeps its own keys", () => {
  expect(press(" ", { on: "BUTTON" })).toBeNull();
  expect(press(" ", { on: "SELECT" })).toBeNull();
  expect(press("s", { on: "SELECT", inMenu: true })).toBeNull();
  expect(press("2", { on: "SELECT", inMenu: true })).toBeNull();
  expect(press("ArrowUp", { on: "INPUT" })).toBeNull();
  expect(press("ArrowDown", { on: "BUTTON", inMenu: true })).toBeNull();
  expect(press("Escape", { on: "BUTTON", inMenu: true })).toBe("escape");
});

test("a held key goes on seeking but switches nothing back and forth", () => {
  expect(press("ArrowLeft", { repeat: true })).toBe("back");
  expect(press("k", { repeat: true })).toBeNull();
  expect(press("n", { repeat: true })).toBeNull();
});
