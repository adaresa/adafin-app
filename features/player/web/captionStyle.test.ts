import { captionStyle } from "./captionStyle";

const settings = {
  subtitleColor: "#FFFF00",
  subtitleSize: 1,
  subtitleBackground: false,
};

test("grows with the picture and with the chosen size", () => {
  const { fontSize } = captionStyle(settings, 1000);
  expect(captionStyle(settings, 500).fontSize).toBeCloseTo(
    Number(fontSize) / 2,
  );
  expect(
    captionStyle({ ...settings, subtitleSize: 2 }, 1000).fontSize,
  ).toBeCloseTo(Number(fontSize) * 2);
});

test("has either a box or a shadow behind the words", () => {
  expect(captionStyle(settings, 1000)).toMatchObject({ color: "#FFFF00" });
  expect(captionStyle(settings, 1000).textShadow).toBeDefined();
  const boxed = captionStyle(
    { ...settings, subtitleBackground: true, subtitleBackgroundOpacity: 80 },
    1000,
  );
  expect(boxed.backgroundColor).toBe("rgb(0 0 0 / 0.8)");
  expect(boxed.textShadow).toBeUndefined();
});
