// "New" badges already popped for this account, by item and label. A badge
// pops the first time it is seen (the first load, a new chapter, a card first
// scrolled to), and is simply there when the same card shows again: a tab
// switch, a refetch, a row scrolled back, a second row with the same title.
// Apart from the badge itself so the account code can clear it without
// loading the animation library.
export const shownBadges = new Set<string>();

/** On sign-out and a user switch: the next account sees its own badges pop. */
export const forgetShownBadges = () => shownBadges.clear();
