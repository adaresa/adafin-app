/**
 * Made-up artwork for the gallery, in the spirit of the mockups' generated
 * art: a gradient, one motif and, on posters, the title. Every title is
 * invented. Drawn as SVG data URIs so the gallery needs no server.
 */

export type Motif = "sun" | "waves" | "moon" | "circles" | "glow" | "stripes";

export interface SampleTitle {
  title: string;
  motif: Motif;
  /** Deep, mid, highlight. */
  colors: [string, string, string];
  serif?: boolean;
}

export const SAMPLES = {
  saltwater: {
    title: "Saltwater Kings",
    motif: "sun",
    colors: ["#05202c", "#0f4c63", "#f4a259"],
  },
  tidebound: {
    title: "Tidebound",
    motif: "waves",
    colors: ["#120b2e", "#3d2a8c", "#c7b8ff"],
    serif: true,
  },
  lowtide: {
    title: "Low Tide",
    motif: "stripes",
    colors: ["#2b1a12", "#a5532b", "#f6d7a7"],
    serif: true,
  },
  lantern: {
    title: "The Ninth Lantern",
    motif: "glow",
    colors: ["#0d0a08", "#3a2412", "#ffb347"],
    serif: true,
  },
  ledger: {
    title: "Moonlit Ledger",
    motif: "moon",
    colors: ["#0a0c24", "#25307a", "#f1e7c6"],
    serif: true,
  },
  orchard: {
    title: "The Glass Orchard",
    motif: "circles",
    colors: ["#0b1f17", "#1f5a43", "#b8f2d0"],
    serif: true,
  },
  signal: {
    title: "Signal Lost",
    motif: "stripes",
    colors: ["#080d1d", "#1d2b5c", "#7fd1ff"],
  },
} satisfies Record<string, SampleTitle>;

const motifShapes = (
  motif: Motif,
  w: number,
  h: number,
  [deep, mid, light]: [string, string, string],
): string => {
  switch (motif) {
    case "sun":
      return `<circle cx="${w * 0.5}" cy="${h * 0.44}" r="${w * 0.36}" fill="${light}" opacity=".1"/><circle cx="${w * 0.5}" cy="${h * 0.44}" r="${w * 0.16}" fill="${light}"/><rect y="${h * 0.57}" width="${w}" height="${h * 0.43}" fill="${deep}" opacity=".88"/>${[
        0, 1, 2, 3, 4, 5,
      ]
        .map(
          (i) =>
            `<rect x="${w * (0.35 + i * 0.015)}" y="${h * (0.6 + i * 0.045)}" width="${w * (0.3 - i * 0.03)}" height="${h * 0.011}" fill="${light}" opacity="${0.75 - i * 0.1}"/>`,
        )
        .join("")}`;
    case "waves":
      return [0, 1, 2, 3, 4, 5, 6]
        .map((i) => {
          const y = h * (0.3 + i * 0.1);
          const amp = h * 0.035 * (1 + i * 0.12);
          const seg = w / 6;
          let d = `M0 ${y}`;
          for (let k = 0; k < 7; k++) {
            d += ` Q ${k * seg + seg / 2} ${y + (k % 2 ? amp : -amp)} ${(k + 1) * seg} ${y}`;
          }
          return `<path d="${d} V ${h} H 0 Z" fill="${i % 2 ? mid : light}" opacity="${0.12 + i * 0.11}"/>`;
        })
        .join("");
    case "moon":
      return `<circle cx="${w * 0.45}" cy="${h * 0.33}" r="${w * 0.2}" fill="${light}"/><circle cx="${w * 0.54}" cy="${h * 0.29}" r="${w * 0.184}" fill="${mid}"/><path d="M0 ${h * 0.8} Q ${w * 0.3} ${h * 0.7} ${w * 0.55} ${h * 0.78} T ${w} ${h * 0.74} V ${h} H 0Z" fill="${deep}" opacity=".9"/>`;
    case "circles":
      return [
        [0.3, 0.3, 0.3],
        [0.7, 0.45, 0.22],
        [0.45, 0.65, 0.26],
      ]
        .map(
          ([x, y, r], i) =>
            `<circle cx="${w * x}" cy="${h * y}" r="${w * r}" fill="${i % 2 ? light : mid}" opacity="${0.25 + i * 0.12}"/>`,
        )
        .join("");
    case "glow":
      return `<circle cx="${w * 0.5}" cy="${h * 0.45}" r="${w * 0.45}" fill="${light}" opacity=".1"/><circle cx="${w * 0.5}" cy="${h * 0.45}" r="${w * 0.25}" fill="${light}" opacity=".18"/><rect x="${w * 0.43}" y="${h * 0.39}" width="${w * 0.14}" height="${h * 0.14}" rx="${w * 0.03}" fill="${light}"/><path d="M0 ${h * 0.86} C ${w * 0.3} ${h * 0.78} ${w * 0.6} ${h * 0.92} ${w} ${h * 0.82} V ${h} H 0Z" fill="${deep}"/>`;
    case "stripes":
      return [0, 1, 2, 3, 4, 5, 6, 7, 8]
        .map(
          (i) =>
            `<rect x="${-w * 0.2}" y="${h * (0.08 + i * 0.11)}" width="${w * 1.4}" height="${h * 0.045}" fill="${light}" opacity="${0.08 + i * 0.07}" transform="rotate(-8 ${w / 2} ${h / 2})"/>`,
        )
        .join("");
  }
};

const escapeXml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A poster (2:3) or still (16:9) for a sample title, as a data URI. */
export const sampleArt = (
  sample: SampleTitle,
  shape: "poster" | "wide",
  variant = 0,
): string => {
  const w = shape === "poster" ? 100 : 160;
  const h = shape === "poster" ? 150 : 90;
  const [deep, mid] = sample.colors;
  const tilt = (0.3 + ((variant * 37) % 40) / 100).toFixed(2);
  const title =
    shape === "poster"
      ? `<text x="50" y="${h * 0.88}" text-anchor="middle" fill="#fff" font-family="${sample.serif ? "Georgia, serif" : "Helvetica, sans-serif"}" font-weight="${sample.serif ? 600 : 700}" font-size="${sample.serif ? 12 : 9.5}" letter-spacing="${sample.serif ? 0 : 0.6}">${escapeXml(sample.serif ? sample.title : sample.title.toUpperCase())}</text>`
      : "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" x1="0" y1="0" x2="${tilt}" y2="1"><stop offset="0" stop-color="${mid}"/><stop offset="1" stop-color="${deep}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>${motifShapes(sample.motif, w, h, sample.colors)}${title}</svg>`;
  // Base64: Android's image loader reads no URL-encoded SVG data URI.
  return `data:image/svg+xml;base64,${btoa(svg)}`;
};
