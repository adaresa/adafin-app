/**
 * ISO 639-1 (2-letter) and ISO 639-2/T tags mapped to their ISO 639-2/B form,
 * so tags from different muxers/servers compare equal ("de"/"deu"/"ger" → "ger").
 * Jellyfin normalizes probe results to 639-2/B, but mkv `LanguageIETF` tags
 * ("en-US") and some muxers' 639-1 or /T tags leak through to mpv's `lang`.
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

/**
 * Script a Chinese region implies when the tag does not name one. Chinese is the
 * one language whose variants are spelled by region about as often as by script
 * ("zh-TW" and "zh-Hant" label the same subtitle), so without this the two
 * spellings could never be told apart from "zh-CN" and "zh-Hans".
 */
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

/**
 * Split a language tag into the parts that tell two tracks apart: the language
 * as 639-2/B, plus the script, region and variants when the tag names them
 * ("pt-BR", "zh-Hant", "sr-Latn-RS", "ca-valencia", "de-CH-1901").
 * Extended-language subtags and extensions are dropped.
 */
const parseLangTag = (raw: string): LangTag => {
  const [primary, ...rest] = raw.trim().toLowerCase().split(/[-_]/);
  const language = LANG_CANONICAL[primary] ?? primary;
  let script: string | undefined;
  let region: string | undefined;
  const variants: string[] = [];
  for (const subtag of rest) {
    // A single character opens an extension or private-use section, where a
    // two-letter subtag is no longer a region ("en-x-us") and a longer one is
    // no longer a variant ("en-x-forced").
    if (subtag.length === 1) break;
    if (!script && !region && /^[a-z]{4}$/.test(subtag)) {
      script = subtag;
    } else if (!region && /^([a-z]{2}|\d{3})$/.test(subtag)) {
      region = subtag;
    } else if (
      // Five to eight characters, or four when the first is a digit ("1901"),
      // which is what keeps a variant apart from a script.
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

/**
 * Variants agree when one side names nothing the other lacks. Naming none is
 * the open case again, and "sl-rozaj" covers the narrower "sl-rozaj-biske".
 */
const variantsAgree = (a: string[], b: string[]): boolean =>
  a.every((v) => b.includes(v)) || b.every((v) => a.includes(v));

/**
 * How closely two language tags agree: 0 when they are different languages or
 * name different variants of one, otherwise higher the more of script, region
 * and variants they have in common. Leaving a subtag out on both sides counts
 * as common, so a bare "por" is closer to another "por" than to "pt-BR".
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
 * Language-tag comparison across ISO 639-1 / 639-2 B/T / IETF variants.
 *
 * Exported because track *selection* needs the same comparison as track
 * *identity*: the user's stored preference comes from Jellyfin's CultureDto,
 * which carries .NET-style 639-2/T codes ("deu", "fra"), while MediaStreams are
 * tagged 639-2/B ("ger", "fre"). Anything comparing those two by string
 * equality — or by truncating to two letters — silently never matches.
 *
 * Script, region and variant subtags count: "pt-BR" is not "pt-PT", "zh-Hans"
 * is not "zh-Hant" and "de-1901" is not "de-1996". A tag that leaves them out
 * matches every variant of its language,
 * which it has to: the server reports the legacy 639-2 tag ("por") for a track
 * mpv reads as "pt-BR" from the same file. That makes this a compatibility
 * check rather than an equivalence, so anything choosing between several
 * matches goes through {@link closestLanguageMatches}.
 */
export const langEq = (a?: string | null, b?: string | null): boolean =>
  langAffinity(a, b) > 0;

/**
 * The entries of `items` whose language agrees best with `lang`, in their
 * original order; empty when none match.
 *
 * {@link langEq} alone accepts both a bare "por" track and a "pt-BR" one for a
 * "pt-BR" pick, and taking the first of those lands on whichever the file lists
 * first. Narrowing to the closest tag keeps the pick on the variant asked for.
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
