import type { ReactNode } from "react";
import { Platform } from "react-native";
import { type TabGroup, TabGroupContext } from "@/hooks/useTabGroup";
import { MiniBarScrim } from "./MiniBarScrim";

/**
 * A tab's stack, whose pages know their tab, with the fade behind the bars over it. On iOS the system draws
 * the tab bar over all of a tab, so only from in here does the fade go under it.
 * On Android the app draws that bar, and the fade with it (`AndroidTabScene`).
 */
export function TabPages({
  tab,
  children,
}: {
  tab: TabGroup;
  children: ReactNode;
}) {
  return (
    <TabGroupContext value={tab}>
      {/* First: the system looks for the tab's stack there. */}
      {children}
      {Platform.OS === "ios" && !Platform.isTV ? <MiniBarScrim /> : null}
    </TabGroupContext>
  );
}
