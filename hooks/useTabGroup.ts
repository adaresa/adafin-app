import { createContext, useContext } from "react";

export type TabGroup =
  | "(home)"
  | "(libraries)"
  | "(manhwa)"
  | "(more)"
  | "(saved)"
  | "(search)"
  | "(tv-favorites)"
  | "(tv-settings)"
  | "(tv-watchlists)";

/** Each tab's layout provides its own. */
export const TabGroupContext = createContext<TabGroup | undefined>(undefined);

/**
 * The tab a page or card is in, undefined outside the tabs. A page never
 * changes tab, so unlike `useSegments` this doesn't draw every card of every
 * page in the stack again on each navigation.
 */
export const useTabGroup = () => useContext(TabGroupContext);
