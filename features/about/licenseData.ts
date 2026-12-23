// The generated licence list is close to a megabyte: required on first use, never at import.
import { UPSTREAM_PROJECT } from "@/constants/Identity";
import type { LicenseDocument, LicensedComponent } from "@/scripts/licenses";

export type { LicensedComponent };

let document: LicenseDocument | null = null;

export const licenseDocument = (): LicenseDocument => {
  if (!document) {
    document = require("./licenses.generated.json") as LicenseDocument;
  }
  return document;
};

/** "app" is Adafin's own licence, "upstream" that of the project it is based on. */
export type LicenseTextKey = number | "app" | "upstream";

export const licenseHref = (key: LicenseTextKey) =>
  ({
    pathname: "/settings/about/license",
    params: { key: String(key) },
  }) as const;

export const aboutHrefs = {
  licenses: { pathname: "/settings/about/licenses" },
  player: { pathname: "/settings/about/player" },
  /** Development builds only. */
  designGallery: { pathname: "/settings/about/design-gallery" },
  /** Measuring builds only. */
  perfTrace: { pathname: "/settings/about/perf-trace" },
} as const;

export interface ResolvedLicense {
  title: string;
  /** Null for Adafin's own. */
  component: Omit<LicensedComponent, "source" | "textId"> | null;
  text: string | null;
}

export const resolveLicense = (
  key: string | undefined,
  appTitle: string,
): ResolvedLicense | null => {
  const doc = licenseDocument();
  if (key === "app") {
    return { title: appTitle, component: null, text: doc.texts[doc.appTextId] };
  }
  if (key === "upstream") {
    return {
      title: UPSTREAM_PROJECT.name,
      component: { ...UPSTREAM_PROJECT, version: null },
      // The same licence as Adafin's own.
      text: doc.texts[doc.appTextId],
    };
  }
  const component =
    key && /^\d+$/.test(key) ? doc.components[Number(key)] : undefined;
  if (!component) return null;
  return {
    title: component.name,
    component,
    text: component.textId ? (doc.texts[component.textId] ?? null) : null,
  };
};

/**
 * Licence files are hard-wrapped near 72 columns, which on a phone breaks every
 * line twice: paragraphs flow, indented clauses, lists and headings keep their lines.
 */
export const reflowLicenseText = (text: string): string => {
  const lines = text.split("\n");
  const indent = (line: string) => line.length - line.trimStart().length;
  const LIST_ITEM = /^([-*•]|\d+[.)]|\(?[a-z0-9]{1,3}\))\s/;
  const RULE = /^[=\-_*#\s]+$/;
  const out: string[] = [];
  // The last source line merged into out's last entry, for its indentation.
  let last: string | undefined;
  for (const line of lines) {
    const previous = out.at(-1);
    const continues =
      previous !== undefined &&
      last !== undefined &&
      last.trim() !== "" &&
      line.trim() !== "" &&
      !RULE.test(last) &&
      !RULE.test(line) &&
      !LIST_ITEM.test(line.trimStart()) &&
      // GPL indents only a paragraph's first line, MPL every line alike.
      (indent(line) <= indent(last) || LIST_ITEM.test(last.trimStart()));
    if (continues) {
      out[out.length - 1] = `${previous.trimEnd()} ${line.trim()}`;
    } else {
      out.push(line);
    }
    last = line;
  }
  return out.join("\n");
};
