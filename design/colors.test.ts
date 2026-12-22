import tailwindConfig from "@/tailwind.config.js";
import { tailwindPalette, tide, withAlpha } from "./colors";
import { glassMode } from "./glass";

describe("Tailwind palette", () => {
  test("upstream's neutral steps are Tide's tokens", () => {
    const { neutral } = tailwindPalette;
    expect(neutral["950"]).toBe(tide.bg);
    expect(neutral["900"]).toBe(tide.surface);
    expect(neutral["800"]).toBe(tide.surface2);
    expect(neutral["500"]).toBe(tide.text3);
    expect(neutral["400"]).toBe(tide.text2);
    expect(neutral["50"]).toBe(tide.text);
  });

  test("the accent tokens come from the accent scale", () => {
    expect(tide.accent).toBe(tailwindPalette.accent["600"]);
    expect(tide.accentText).toBe(tailwindPalette.accent["400"]);
    expect(tide.accentSoft).toBe(withAlpha(tide.accent, 0.16));
    expect(tide.onAccent).toBe(tailwindPalette.onAccent);
  });

  test("tailwind.config.js reads the same palette for neutral, gray, accent and purple", () => {
    const colors = tailwindConfig.theme.extend.colors;
    expect(colors.neutral).toEqual(tailwindPalette.neutral);
    expect(colors.gray).toEqual(tailwindPalette.neutral);
    expect(colors.accent).toEqual(tailwindPalette.accent);
    expect(colors["on-accent"]).toBe(tide.onAccent);
    // Upstream's classes say purple; they follow the accent.
    expect(colors.purple).toEqual(tailwindPalette.accent);
  });

  test("every scale has all eleven steps, so no default step leaks through", () => {
    const steps = [
      "50",
      "100",
      "200",
      "300",
      "400",
      "500",
      "600",
      "700",
      "800",
      "900",
      "950",
    ];
    expect(Object.keys(tailwindPalette.neutral)).toEqual(steps);
    expect(Object.keys(tailwindPalette.accent)).toEqual(steps);
  });
});

describe("withAlpha", () => {
  test("turns a hex token into rgba", () => {
    expect(withAlpha("#9333EA", 0.16)).toBe("rgba(147, 51, 234, 0.16)");
    expect(withAlpha(tide.bg, 0)).toBe("rgba(7, 6, 10, 0)");
  });

  test("leaves anything else as it is", () => {
    expect(withAlpha(tide.line, 0.5)).toBe(tide.line);
  });
});

/** WCAG relative luminance of a #RRGGBB colour. */
const luminance = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  const channel = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return (
    0.2126 * channel((value >> 16) & 255) +
    0.7152 * channel((value >> 8) & 255) +
    0.0722 * channel(value & 255)
  );
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("contrast", () => {
  const texts = [
    "text",
    "textBody",
    "text2",
    "text3",
    "accentText",
    "positive",
    "waiting",
    "danger",
  ] as const;

  test.each(["bg", "surface", "surface2"] as const)(
    "every text token passes 4.5:1 on %s",
    (ground) => {
      // The names that fall short, so a failure says which.
      const failing = texts.filter(
        (name) => contrast(tide[name], tide[ground]) < 4.5,
      );
      expect(failing).toEqual([]);
    },
  );

  test("the accent fill stands out on the page and its cards", () => {
    for (const ground of ["bg", "surface", "surface2"] as const) {
      expect(contrast(tide.accent, tide[ground])).toBeGreaterThanOrEqual(3);
    }
  });

  test("onAccent on the accent fill passes 4.5:1", () => {
    expect(contrast(tide.onAccent, tide.accent)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("glassMode", () => {
  const base = {
    reduceTransparency: false,
    liquidGlass: false,
    platform: "ios",
    hasBlurTarget: false,
  };

  test("Liquid Glass on iOS 26, the blur material before it", () => {
    expect(glassMode({ ...base, liquidGlass: true })).toBe("liquid");
    expect(glassMode(base)).toBe("blur");
  });

  test("Android blurs only over a scene that names its backdrop", () => {
    expect(glassMode({ ...base, platform: "android" })).toBe("solid");
    expect(
      glassMode({ ...base, platform: "android", hasBlurTarget: true }),
    ).toBe("blur");
  });

  test("Reduce Transparency is always solid", () => {
    expect(
      glassMode({ ...base, liquidGlass: true, reduceTransparency: true }),
    ).toBe("solid");
  });
});
