# A Hidden Tab's Copy Of A Page Wins A Duplicate URL, And Native Tabs Send It Home

**Date**: 2026-12-01
**Category**: navigation
**Key files**: `app/(auth)/(account)/`, `adafin/shell/routes.test.ts`, `node_modules/expo-router/build/fork/getStateFromPath-forks.js`, `node_modules/expo-router/build/standard-navigation/useVisibleTabsWithRedirect.js`

## Detail

When two route files answer the same URL (two groups each holding `settings.tsx`),
`getRouteConfigSorter` ranks them by how many of their groups match the screen the push
comes from, then by anchor, then file order. From any screen inside the tabs, a copy in
a tab group shares `(auth)` and `(tabs)` with it; a copy in a stack outside the tabs
shares only `(auth)`. So the tab group's copy wins every push made from a tab, and
every link the app is opened with.

Native tabs show only groups with a visible trigger. `useVisibleTabsWithRedirect`
replaces a focused route in a hidden or undeclared group with the initial tab, dropping
the page, and a link into one can leave a black screen.

M8 met both when More left the bar: re-exporting Settings into a modal stack beside a
hidden `(more)` worked only for pushes made inside that stack; `/settings` from Home or
a link went to the hidden tab. Moving the pages (not copying them) into
`app/(auth)/(account)/` left one route per URL. A page that must stay reachable cannot
live in a hidden tab group, and a copy beside it does not help.
