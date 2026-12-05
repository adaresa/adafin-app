/**
 * ISO 639-1 and 639-2/T tags mapped to 639-2/B ("de"/"deu"/"ger" → "ger").
 * Jellyfin reports 639-2/B, but mpv's `lang` sees whatever the muxer wrote.
 */
const LANG_CANONICAL: Record<string, string> = {
  // ISO 639-1 → 639-2/B
  aa: "aar",
  ab: "abk",
  ae: "ave",
  af: "afr",
  ak: "aka",
  am: "amh",
  an: "arg",
  ar: "ara",
  as: "asm",
  av: "ava",
  ay: "aym",
  az: "aze",
  ba: "bak",
  be: "bel",
  bg: "bul",
  bh: "bih",
  bi: "bis",
  bm: "bam",
  bn: "ben",
  bo: "tib",
  br: "bre",
  bs: "bos",
  ca: "cat",
  ce: "che",
  ch: "cha",
  co: "cos",
  cr: "cre",
  cs: "cze",
  cu: "chu",
  cv: "chv",
  cy: "wel",
  da: "dan",
  de: "ger",
  dv: "div",
  dz: "dzo",
  ee: "ewe",
  el: "gre",
  en: "eng",
  eo: "epo",
  es: "spa",
  et: "est",
  eu: "baq",
  fa: "per",
  ff: "ful",
  fi: "fin",
  fj: "fij",
  fo: "fao",
  fr: "fre",
  fy: "fry",
  ga: "gle",
  gd: "gla",
  gl: "glg",
  gn: "grn",
  gu: "guj",
  gv: "glv",
  ha: "hau",
  he: "heb",
  hi: "hin",
  ho: "hmo",
  hr: "hrv",
  ht: "hat",
  hu: "hun",
  hy: "arm",
  hz: "her",
  ia: "ina",
  id: "ind",
  ie: "ile",
  ig: "ibo",
  ii: "iii",
  ik: "ipk",
  io: "ido",
  is: "ice",
  it: "ita",
  iu: "iku",
  ja: "jpn",
  jv: "jav",
  ka: "geo",
  kg: "kon",
  ki: "kik",
  kj: "kua",
  kk: "kaz",
  kl: "kal",
  km: "khm",
  kn: "kan",
  ko: "kor",
  kr: "kau",
  ks: "kas",
  ku: "kur",
  kv: "kom",
  kw: "cor",
  ky: "kir",
  la: "lat",
  lb: "ltz",
  lg: "lug",
  li: "lim",
  ln: "lin",
  lo: "lao",
  lt: "lit",
  lu: "lub",
  lv: "lav",
  mg: "mlg",
  mh: "mah",
  mi: "mao",
  mk: "mac",
  ml: "mal",
  mn: "mon",
  mr: "mar",
  ms: "may",
  mt: "mlt",
  my: "bur",
  na: "nau",
  nb: "nob",
  nd: "nde",
  ne: "nep",
  ng: "ndo",
  nl: "dut",
  nn: "nno",
  no: "nor",
  nr: "nbl",
  nv: "nav",
  ny: "nya",
  oc: "oci",
  oj: "oji",
  om: "orm",
  or: "ori",
  os: "oss",
  pa: "pan",
  pi: "pli",
  pl: "pol",
  ps: "pus",
  pt: "por",
  qu: "que",
  rm: "roh",
  rn: "run",
  ro: "rum",
  ru: "rus",
  rw: "kin",
  sa: "san",
  sc: "srd",
  sd: "snd",
  se: "sme",
  sg: "sag",
  si: "sin",
  sk: "slo",
  sl: "slv",
  sm: "smo",
  sn: "sna",
  so: "som",
  sq: "alb",
  sr: "srp",
  ss: "ssw",
  st: "sot",
  su: "sun",
  sv: "swe",
  sw: "swa",
  ta: "tam",
  te: "tel",
  tg: "tgk",
  th: "tha",
  ti: "tir",
  tk: "tuk",
  tl: "tgl",
  tn: "tsn",
  to: "ton",
  tr: "tur",
  ts: "tso",
  tt: "tat",
  tw: "twi",
  ty: "tah",
  ug: "uig",
  uk: "ukr",
  ur: "urd",
  uz: "uzb",
  ve: "ven",
  vi: "vie",
  vo: "vol",
  wa: "wln",
  wo: "wol",
  xh: "xho",
  yi: "yid",
  yo: "yor",
  za: "zha",
  zh: "chi",
  zu: "zul",
  // ISO 639-2/T → /B (the 20 languages with two distinct 3-letter codes)
  bod: "tib",
  ces: "cze",
  cym: "wel",
  deu: "ger",
  ell: "gre",
  eus: "baq",
  fas: "per",
  fra: "fre",
  hye: "arm",
  isl: "ice",
  kat: "geo",
  mkd: "mac",
  mri: "mao",
  msa: "may",
  mya: "bur",
  nld: "dut",
  ron: "rum",
  slk: "slo",
  sqi: "alb",
  zho: "chi",
};

// Chinese variants are spelled by region as often as by script ("zh-TW" and
// "zh-Hant" are the same subtitle), so a region implies its script.
const CHINESE_REGION_SCRIPT: Record<string, string> = {
  cn: "hans",
  sg: "hans",
  tw: "hant",
  hk: "hant",
  mo: "hant",
};

type LangTag = {
  language: string;
  script?: string;
  region?: string;
  variants: string[];
};

/** Language as 639-2/B plus script, region and variants; extensions dropped. */
const parseLangTag = (raw: string): LangTag => {
  const [primary, ...rest] = raw.trim().toLowerCase().split(/[-_]/);
  const language = LANG_CANONICAL[primary] ?? primary;
  let script: string | undefined;
  let region: string | undefined;
  const variants: string[] = [];
  for (const subtag of rest) {
    // A single character opens an extension ("en-x-us"): nothing after it counts.
    if (subtag.length === 1) break;
    if (!script && !region && /^[a-z]{4}$/.test(subtag)) {
      script = subtag;
    } else if (!region && /^([a-z]{2}|\d{3})$/.test(subtag)) {
      region = subtag;
    } else if (
      // 5-8 characters, or 4 starting with a digit ("1901"), unlike a script.
      /^([a-z0-9]{5,8}|\d[a-z0-9]{3})$/.test(subtag) &&
      !variants.includes(subtag)
    ) {
      variants.push(subtag);
    }
  }
  if (!script && region && language === "chi") {
    script = CHINESE_REGION_SCRIPT[region];
  }
  return { language, script, region, variants };
};

/** A subtag one side leaves out is open, so it agrees with anything. */
const subtagAgrees = (a?: string, b?: string): boolean => !a || !b || a === b;

/** One side's variants contain the other's ("sl-rozaj" covers "sl-rozaj-biske"). */
const variantsAgree = (a: string[], b: string[]): boolean =>
  a.every((v) => b.includes(v)) || b.every((v) => a.includes(v));

/**
 * 0 for different languages or conflicting subtags, higher the more subtags
 * agree. Both leaving one out counts, so "por" is closer to "por" than "pt-BR".
 */
export const langAffinity = (a?: string | null, b?: string | null): number => {
  if (!a || !b) return 0;
  const x = parseLangTag(a);
  const y = parseLangTag(b);
  if (x.language !== y.language) return 0;
  if (!subtagAgrees(x.script, y.script)) return 0;
  if (!subtagAgrees(x.region, y.region)) return 0;
  if (!variantsAgree(x.variants, y.variants)) return 0;
  return (
    1 +
    Number(x.script === y.script) +
    Number(x.region === y.region) +
    // One list is inside the other by now, so equal length is the same list.
    Number(x.variants.length === y.variants.length)
  );
};

/**
 * Language tags compared across 639-1, 639-2 B/T and IETF: the stored
 * preference is 639-2/T ("deu"), streams are 639-2/B ("ger"). A bare tag
 * matches every variant, since the server says "por" where mpv reads "pt-BR";
 * choosing among matches goes through {@link closestLanguageMatches}.
 */
export const langEq = (a?: string | null, b?: string | null): boolean =>
  langAffinity(a, b) > 0;

/**
 * The entries whose language agrees best with `lang`, in order; empty when
 * none match. Keeps a "pt-BR" pick off a bare "por" track listed first.
 */
export const closestLanguageMatches = <T>(
  items: T[],
  lang: string | null | undefined,
  languageOf: (item: T) => string | null | undefined,
): T[] => {
  let best = 0;
  let closest: T[] = [];
  for (const item of items) {
    const affinity = langAffinity(languageOf(item), lang);
    if (affinity === 0 || affinity < best) continue;
    if (affinity > best) {
      best = affinity;
      closest = [];
    }
    closest.push(item);
  }
  return closest;
};
