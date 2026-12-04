const REGIONAL_INDICATOR_A = 0x1f1e6;

export const countryFlagEmoji = (isoCode: string): string | null => {
  const code = isoCode.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return null;
  return String.fromCodePoint(
    ...Array.from(
      code,
      (letter) => REGIONAL_INDICATOR_A + letter.charCodeAt(0) - 65,
    ),
  );
};
