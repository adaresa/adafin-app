# Title serif (Android)

Tide sets its titles in New York on iOS (`ui-serif`). Android has no New York, and the system `serif` alias belongs
to the vendor: OxygenOS draws it as sans. Android therefore bundles one face, registered by the `expo-font` plugin
in `app.json` as the family `SourceSerif4` at weight 600, and `design/type.ts` asks for it.

## Why this face

Source Serif 4 is a transitional serif with moderate contrast, a large x-height and bracketed serifs, built to sit
next to a sans: the same brief as New York. Its Subhead optical size is drawn for 20–30 pt, the middle of the title
sizes (17–34), so one file serves every title. All serif styles use weight 600, the only weight shipped.

## Provenance

- `SourceSerif4Subhead-Semibold.ttf` from Adobe's `source-serif` release 4.005R
  (https://github.com/adobe-fonts/source-serif, `source-serif-4.005_Desktop.zip`, `TTF/`)
  sha256 `d8f7910a7d891240af43eb79d9e130e71956d500e3bac4d5db122e090bec2fbe`

Licensed under the SIL Open Font License 1.1, see `OFL.txt`.
