const SEERR_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "long",
  day: "numeric",
};

const canonical = (tag: string): string | undefined => {
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
};

// The language alone when it names its own region (pt-BR); undefined leaves
// the device's.
export const seerrLocaleTag = (
  locale: string,
  region: string,
): string | undefined =>
  locale.includes("-")
    ? canonical(locale)
    : (canonical(`${locale}-${region}`) ?? canonical(locale));

// Seerr's dates are days read as midnight UTC: shown in UTC, or they fall on
// the day before west of UTC.
export const formatSeerrDate = (
  date: string | null | undefined,
  tag: string | undefined,
  format: Intl.DateTimeFormatOptions = SEERR_DATE_FORMAT,
): string | undefined => {
  if (!date) return undefined;
  const day = new Date(date);
  if (Number.isNaN(day.getTime())) return undefined;
  return day.toLocaleDateString(tag, { ...format, timeZone: "UTC" });
};
