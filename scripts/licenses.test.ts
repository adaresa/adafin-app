import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  buildLicenseDocument,
  generateLicenses,
  licenseOf,
  parsePodAcknowledgements,
  serialize,
  urlOf,
} from "./licenses";

let root: string;

const write = (file: string, content: string) => {
  const full = path.join(root, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, content);
};

const pkg = (dir: string, json: Record<string, unknown>) =>
  write(path.join(dir, "package.json"), JSON.stringify(json));

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "adafin-licenses-"));
  pkg(".", {
    name: "app",
    dependencies: { a: "^1", c: "^1" },
    devDependencies: { "dev-only": "^1" },
  });
  write("LICENSE.txt", "MPL text");
  write("features/about/texts/GPL.txt", "GPL text\r\n");
  write(
    "features/about/nativeComponents.json",
    JSON.stringify([
      {
        name: "Player",
        version: "1.0",
        license: "GPL-3.0",
        textFiles: ["features/about/texts/GPL.txt"],
      },
    ]),
  );
  write("features/about/texts/OFL.txt", "OFL text");
  write(
    "features/about/fonts.json",
    JSON.stringify([
      {
        name: "Face",
        version: "2.0",
        license: "OFL-1.1",
        notice: "Copyright Face Authors",
        textFiles: ["features/about/texts/OFL.txt"],
      },
    ]),
  );
  pkg("node_modules/a", {
    name: "a",
    version: "1.0.0",
    license: "MIT",
    repository: "git+https://github.com/o/a.git",
    dependencies: { b: "^2" },
  });
  write("node_modules/a/LICENSE", "MIT text\n");
  // `a` needs b@2, nested; the root has b@1 for `c`.
  pkg("node_modules/a/node_modules/b", {
    name: "b",
    version: "2.0.0",
    license: "Apache-2.0",
  });
  write("node_modules/a/node_modules/b/LICENSE.txt", "Apache text");
  write("node_modules/a/node_modules/b/NOTICE", "Notice text");
  pkg("node_modules/b", { name: "b", version: "1.0.0", license: "ISC" });
  pkg("node_modules/c", {
    name: "c",
    version: "1.0.0",
    license: "MIT",
    dependencies: { b: "^1" },
  });
  write("node_modules/c/license.md", "MIT text");
  pkg("node_modules/dev-only", { name: "dev-only", version: "1.0.0" });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("buildLicenseDocument", () => {
  it("lists the closure of dependencies, nested copies included, and no dev dependency", () => {
    const { components } = buildLicenseDocument({ rootDir: root });

    expect(components.map((c) => `${c.source}:${c.name}@${c.version}`)).toEqual(
      [
        "native:Player@1.0",
        "font:Face@2.0",
        "npm:a@1.0.0",
        "npm:b@1.0.0",
        "npm:b@2.0.0",
        "npm:c@1.0.0",
      ],
    );
  });

  it("shares one text between packages with the same licence file and joins NOTICE after LICENSE", () => {
    const { components, texts } = buildLicenseDocument({ rootDir: root });
    const byKey = Object.fromEntries(
      components.map((c) => [`${c.name}@${c.version}`, c]),
    );

    expect(byKey["a@1.0.0"].textId).toBe(byKey["c@1.0.0"].textId);
    expect(texts[byKey["b@2.0.0"].textId!]).toBe(
      "Apache text\n\nNotice text\n",
    );
    // b@1 ships no licence file: it is listed with its licence name only.
    expect(byKey["b@1.0.0"].textId).toBeNull();
    expect(texts[byKey["Player@1.0"].textId!]).toBe("GPL text\n");
    // A font's own copyright notice comes before the licence it is under.
    expect(texts[byKey["Face@2.0"].textId!]).toBe(
      "Copyright Face Authors\n\nOFL text\n",
    );
    expect(Object.keys(texts)).toHaveLength(5);
  });

  it("carries the app's own licence from LICENSE.txt", () => {
    const { appTextId, texts } = buildLicenseDocument({ rootDir: root });

    expect(texts[appTextId]).toBe("MPL text\n");
  });

  it("fails naming a dependency that is not installed", () => {
    pkg(".", { name: "app", dependencies: { a: "^1", gone: "^1" } });

    expect(() => buildLicenseDocument({ rootDir: root })).toThrow(/gone/);
  });

  it("adds the pods from CocoaPods' acknowledgements after the npm packages", () => {
    const document = buildLicenseDocument({
      rootDir: root,
      podsPlist: PODS_PLIST,
    });

    const pods = document.components.filter((c) => c.source === "cocoapods");
    expect(pods.map((c) => c.name)).toEqual(["google-cast-sdk", "SDWebImage"]);
    expect(document.components.at(-1)?.name).toBe("SDWebImage");
  });

  it("serializes the same tree to the same bytes", () => {
    const first = serialize(buildLicenseDocument({ rootDir: root }));
    const second = serialize(buildLicenseDocument({ rootDir: root }));

    expect(second).toBe(first);
    expect(first).not.toContain("\r");
  });
});

describe("generateLicenses", () => {
  const output = () =>
    path.join(root, "features/about/licenses.generated.json");

  // The store build's step: a list without the pods must fail the build.
  it("with requirePods, fails and writes nothing when there are no pods", () => {
    const result = generateLicenses({ rootDir: root, requirePods: true });

    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/No pods/);
    expect(existsSync(output())).toBe(false);
  });

  it("with requirePods, writes the list once pod install has run", () => {
    write(
      "ios/Pods/Target Support Files/Pods-App/Pods-App-acknowledgements.plist",
      PODS_PLIST,
    );

    const result = generateLicenses({ rootDir: root, requirePods: true });

    expect(result.ok).toBe(true);
    expect(result.message).toMatch(/\(2 pods\)/);
    expect(existsSync(output())).toBe(true);
  });
});

describe("licenseOf", () => {
  it("reads the license field, an object form and the deprecated licenses array", () => {
    expect(licenseOf({ license: " MIT " })).toBe("MIT");
    expect(licenseOf({ license: { type: "BSD-3-Clause" } })).toBe(
      "BSD-3-Clause",
    );
    expect(
      licenseOf({ licenses: [{ type: "MIT" }, { type: "Apache-2.0" }] }),
    ).toBe("(MIT OR Apache-2.0)");
    expect(licenseOf({})).toBe("UNKNOWN");
  });
});

describe("urlOf", () => {
  it("turns the repository forms npm accepts into https addresses", () => {
    expect(urlOf({ repository: "git+https://github.com/o/r.git" })).toBe(
      "https://github.com/o/r",
    );
    expect(urlOf({ repository: { url: "git://github.com/o/r.git" } })).toBe(
      "https://github.com/o/r",
    );
    expect(urlOf({ repository: "github:o/r" })).toBe("https://github.com/o/r");
    expect(urlOf({ repository: "o/r" })).toBe("https://github.com/o/r");
    expect(urlOf({ repository: "git@github.com:o/r.git" })).toBe(
      "https://github.com/o/r",
    );
    expect(urlOf({ homepage: "https://example.org" })).toBe(
      "https://example.org",
    );
    expect(urlOf({})).toBeNull();
  });
});

describe("parsePodAcknowledgements", () => {
  it("keeps each pod with its licence text and drops CocoaPods' header and footer", () => {
    expect(parsePodAcknowledgements(PODS_PLIST)).toEqual([
      {
        name: "google-cast-sdk",
        license: "Commercial",
        text: "Copyright 2024 Google & co <cast>\n",
      },
      { name: "SDWebImage", license: "MIT", text: "MIT text\n" },
    ]);
  });
});

const PODS_PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0">
<dict>
  <key>PreferenceSpecifiers</key>
  <array>
    <dict>
      <key>FooterText</key>
      <string>This application makes use of the following third party libraries:</string>
      <key>Title</key>
      <string>Acknowledgements</string>
      <key>Type</key>
      <string>PSGroupSpecifier</string>
    </dict>
    <dict>
      <key>FooterText</key>
      <string>Copyright 2024 Google &amp; co &lt;cast&gt;</string>
      <key>License</key>
      <string>Commercial</string>
      <key>Title</key>
      <string>google-cast-sdk</string>
      <key>Type</key>
      <string>PSGroupSpecifier</string>
    </dict>
    <dict>
      <key>FooterText</key>
      <string>MIT text</string>
      <key>License</key>
      <string>MIT</string>
      <key>Title</key>
      <string>SDWebImage</string>
      <key>Type</key>
      <string>PSGroupSpecifier</string>
    </dict>
    <dict>
      <key>FooterText</key>
      <string>Generated by CocoaPods - https://cocoapods.org</string>
      <key>Title</key>
      <string></string>
      <key>Type</key>
      <string>PSGroupSpecifier</string>
    </dict>
  </array>
  <key>StringsTable</key>
  <string>Acknowledgements</string>
  <key>Title</key>
  <string>Acknowledgements</string>
</dict>
</plist>
`;
