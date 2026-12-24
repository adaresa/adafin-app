# Adafin in a browser

The same app, built with Expo for the web. The Jellyfin plugin serves it at
`/adafin/web/app` on the server's own address, so the page always talks to the
server it came from (`utils/jellyfin/ownServer.web.ts`).

    bun scripts/web-build.ts      # into dist/web; fails when the first load grows too large
    bun scripts/web-smoke.ts      # opens it in Chrome: the sign-in page must draw
    bunx expo start --web         # development; asks for a server address

Restart the development server after adding a `.web.tsx` file: it does not
notice a new one.

## Where web code goes

- A screen or part that needs another layout on a computer gets a `.web.tsx` file
  beside the phone's, with the same props. Hooks, queries and texts stay shared.
- Layout in `.web.tsx` files is plain HTML with a CSS module. Colours and fonts
  come from the variables in `web/theme.css` and `web/theme.ts`, never as values.
- Phone and TV files should not learn about the web. Where one line has to
  differ, `Platform.OS === "web"` is enough.
- `web/stubs/` stands in for packages that exist only as native code; they are
  swapped in `metro.config.js`. A stand-in answers "nothing here", so a feature
  built on one must be hidden on the web, not left to fail quietly.
- Seerr can't be called from a page, so `features/seerr/relay.web.ts` goes
  through the plugin, which also keeps Seerr's session (its `docs/api.md`).
- Secrets are not kept after the page closes (`web/stubs/secureStore.js`).

- Tailwind classes work as on a phone. For that NativeWind takes `className` from
  every component of ours, so one that wants a CSS module's class takes it as
  `classes`. Plain elements keep `className`.
- An effect that returns `scrollTo(...)` or another promise crashes the page:
  give it braces.

## Shared pieces

- **Menus**: `useActionSheet` draws one at the button or the pointer that asked
  for it (`components/menu/ActionSheetHost.web.tsx`). For a menu of your own,
  with groups, icons and choices that stay open: `components/menu/web/Menu.tsx`.
- **Questions and messages**: `Alert.alert`, as on a phone.
- **Pop-ups**: every bottom sheet opens as a dialog in the middle of the window
  (`web/stubs/bottomSheet.tsx`). The bare frame is `components/menu/web/Dialog.tsx`.
- **Margins**: `var(--page)` is `layout.screenMargin`: 56, or 24 when the window
  is narrower than 900 when the page loads.

## What not to touch for the web

Changes to the root `.gitignore` or to `scripts` in `package.json` change the
native fingerprint, and phones stop receiving over-the-air updates until their
next build. The build is a script of its own for that reason.
