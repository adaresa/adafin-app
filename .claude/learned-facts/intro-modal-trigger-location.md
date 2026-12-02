# Intro Modal Trigger Location

**Date**: 2025-01-09
**Category**: navigation
**Key files**: `adafin/home/useHomeLifecycle.ts` (phone, since Adafin's M9; upstream's was `components/home/Home.tsx`), `app/(auth)/(tabs)/_layout.tsx`

## Detail

The intro modal trigger logic should be in the `Home.tsx` component, not in the tabs `_layout.tsx`. Triggering modals from tab layout can interfere with native bottom tabs navigation.

On the phone, Adafin's Home (`adafin/home/HomeScreen.tsx`) replaced upstream's `HomeMobile`, so the trigger lives in its `useHomeLifecycle` hook, still in Home and still behind the post-sign-in save-account sheet (`pendingAccountSaveAtom`).
