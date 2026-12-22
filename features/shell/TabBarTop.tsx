import { createContext, type ReactNode, useContext } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MINI_PLAYER_TAB_BAR_TOP } from "@/constants/Music";

const TabBarTopContext = createContext(MINI_PLAYER_TAB_BAR_TOP);

/**
 * Around the tabs, where the bottom inset is the window's. Inside a tab iOS
 * counts its tab bar into it, so what a page floats over the bar asks here.
 */
export function TabBarTopProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <TabBarTopContext value={insets.bottom + MINI_PLAYER_TAB_BAR_TOP}>
      {children}
    </TabBarTopContext>
  );
}

/** The tab bar's top edge, from the window's bottom. */
export const useTabBarTop = () => useContext(TabBarTopContext);
