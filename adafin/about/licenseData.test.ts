import {
  licenseDocument,
  reflowLicenseText,
  resolveLicense,
} from "./licenseData";

describe("the committed licence list", () => {
  it("has a text for every text id it names", () => {
    const { appTextId, components, texts } = licenseDocument();

    expect(texts[appTextId]).toMatch(/^Mozilla Public License Version 2\.0/);
    for (const component of components) {
      if (component.textId) expect(texts[component.textId]).toBeTruthy();
    }
  });

  it("lists the GPL video player first, with the full GPL-3.0 text", () => {
    const [first] = licenseDocument().components;

    expect(first.source).toBe("native");
    expect(first.name).toMatch(/^MPVKit/);
    expect(resolveLicense("0", "AdaFin")?.text).toMatch(
      /GNU GENERAL PUBLIC LICENSE\s+Version 3, 29 June 2007/,
    );
  });
});

describe("resolveLicense", () => {
  it("opens AdaFin's own licence under the given title", () => {
    const license = resolveLicense("app", "AdaFin licence");

    expect(license?.title).toBe("AdaFin licence");
    expect(license?.component).toBeNull();
    expect(license?.text).toMatch(/^Mozilla Public License/);
  });

  it("answers null for a key that names no component", () => {
    const count = licenseDocument().components.length;

    expect(resolveLicense(String(count), "AdaFin")).toBeNull();
    expect(resolveLicense("1.5", "AdaFin")).toBeNull();
    expect(resolveLicense("x", "AdaFin")).toBeNull();
    // Number("") is 0: an empty param must not open the first licence.
    expect(resolveLicense("", "AdaFin")).toBeNull();
    expect(resolveLicense(undefined, "AdaFin")).toBeNull();
  });

  it("gives no text, not an empty one, for a package without a licence file", () => {
    const index = licenseDocument().components.findIndex((c) => !c.textId);

    expect(resolveLicense(String(index), "AdaFin")?.text).toBeNull();
  });
});

describe("reflowLicenseText", () => {
  it("joins a hard-wrapped paragraph and keeps blank lines between paragraphs", () => {
    const text = [
      "Permission is hereby granted,",
      "free of charge.",
      "",
      "THE SOFTWARE IS PROVIDED",
      "WITHOUT WARRANTY.",
    ].join("\n");

    expect(reflowLicenseText(text)).toBe(
      [
        "Permission is hereby granted, free of charge.",
        "",
        "THE SOFTWARE IS PROVIDED WITHOUT WARRANTY.",
      ].join("\n"),
    );
  });

  it("keeps indented paragraph starts, list items and heading rules on their own lines", () => {
    const text = [
      "Mozilla Public License Version 2.0",
      "==================================",
      "",
      "1. Definitions",
      "--------------",
      "  The licenses for most software",
      "are designed to take away your freedom.",
      "* first item",
      "(a) second item",
    ].join("\n");

    expect(reflowLicenseText(text)).toBe(
      [
        "Mozilla Public License Version 2.0",
        "==================================",
        "",
        "1. Definitions",
        "--------------",
        "  The licenses for most software are designed to take away your freedom.",
        "* first item",
        "(a) second item",
      ].join("\n"),
    );
  });

  it("joins MPL's evenly indented definitions and list items that hang under their marker", () => {
    const text = [
      '1.1. "Contributor"',
      "    means each individual or legal entity that creates, contributes to",
      "    the creation of Covered Software.",
      "",
      "    (a) that the initial Contributor has attached the notice described",
      "        in Exhibit B to the Covered Software; or",
      "",
      "    (b) that the Covered Software was made available",
    ].join("\n");

    expect(reflowLicenseText(text)).toBe(
      [
        '1.1. "Contributor"',
        "    means each individual or legal entity that creates, contributes to the creation of Covered Software.",
        "",
        "    (a) that the initial Contributor has attached the notice described in Exhibit B to the Covered Software; or",
        "",
        "    (b) that the Covered Software was made available",
      ].join("\n"),
    );
  });
});
