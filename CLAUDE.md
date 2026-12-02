# CLAUDE.md

Adafin's knowledge (how we work, the app's areas, decisions, pitfalls) lives in a separate local knowledge base, not in
this repository.

1. **Read `~/Documents/GitHub/adafin-kb/index.md` first.** It is short and holds the rules that always apply.
2. **Then read only what your task needs:** the hub for its area, and the notes that hub points to. Don't read the
   whole base.
3. **When you learn something hard-won,** add it to the base in the same piece of work (`/reflect` does this). Don't
   add it here.

If the base isn't there, ask the user where it is instead of guessing. The two rules that matter most are: use `bun`,
never `npm`, `yarn` or `npx`; and navigate with `useAppRouter` from `@/hooks/useAppRouter`, never `expo-router`'s
router.
