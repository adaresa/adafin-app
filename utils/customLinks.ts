/** From the web config's hand-edited JSON: only the name is checked up front. */
export interface MenuLink {
  name: string;
  url?: unknown;
  icon?: unknown;
}

export const isMenuLink = (value: unknown): value is MenuLink =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { name?: unknown }).name === "string";

/** Both reject when they cannot open the link. */
export interface CustomLinkOpeners {
  /** On iOS only takes http and https. */
  browser: (url: string) => Promise<unknown>;
  system: (url: string) => Promise<unknown>;
}

// RFC 3986: a letter, then letters, digits, "+", "-" or ".", up to the colon.
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;

const WEB_SCHEMES = ["http", "https"];

/**
 * Web addresses go to the in-app browser, other schemes (an app's own) to the
 * system. No scheme opens nothing: prefixing one would be a guess.
 */
export const openCustomLink = async (
  url: unknown,
  openers: CustomLinkOpeners,
): Promise<boolean> => {
  if (typeof url !== "string") return false;

  const address = url.trim();
  const scheme = SCHEME.exec(address)?.[1].toLowerCase();
  if (!scheme) return false;

  if (WEB_SCHEMES.includes(scheme)) {
    try {
      await openers.browser(address);
      return true;
    } catch {
      // Android refuses when no browser offers custom tabs; the system may still open it.
    }
  }

  try {
    await openers.system(address);
    return true;
  } catch {
    return false;
  }
};
