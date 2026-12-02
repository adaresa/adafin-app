# A Native Tabs `md` Icon Writes a PNG on Every Render

**Date**: 2026-12-02
**Category**: navigation
**Key files**: `app/(auth)/(tabs)/_layout.tsx`, `node_modules/expo-router/build/native-tabs/utils/materialIconConverter.android.js`, `assets/icons/material.*.png`

## Detail

On Android, `NativeTabs.Trigger.Icon md='…'` becomes `unstable_getMaterialSymbolSourceAsync(name, 24, 'white')`
from expo-symbols, called again for every render of the tab layout. Each call is a new promise that renders the
glyph with expo-font's `renderToImageAsync` into a new `<uuid>.png` in the app's cache folder, and the resolved image
is handed to the native tab bar again. The emulator had 2,767 of these files (three sizes, one per icon) after a
day. Give tab icons a static `src` PNG instead (the Material ones are cut from
`@expo-google-fonts/material-symbols` at 256 px, white on transparent); `sf` still wins on iOS.
