import { Redirect, useSegments } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { WATCH_HREF } from "@/features/shell/routes";
import { TabBarTopProvider } from "@/features/shell/TabBarTop";
import { WebShell } from "@/features/shell/WebShell";
import { useAdaFinSession } from "@/hooks/useAdaFinSession";

export { RouteErrorBoundary as ErrorBoundary };
export const unstable_settings = { anchor: "(home)" };

/** The tabs in a browser: the phone's pages under one bar across the top. */
export default function TabLayout() {
  const segments: string[] = useSegments();
  const read = useAdaFinSession();
  if (segments.at(-1) === "(tabs)") {
    return <Redirect href='/(auth)/(tabs)/(home)' />;
  }
  return (
    <TabBarTopProvider>
      <WebShell read={read}>
        <Tabs style={{ flex: 1 }}>
          <TabSlot />
          {/* The bar is `WebShell`'s: this only names the tabs. */}
          <TabList style={{ display: "none" }}>
            <TabTrigger name='home' href='/(auth)/(tabs)/(home)' />
            <TabTrigger name='watch' href={WATCH_HREF} />
            <TabTrigger name='read' href='/(auth)/(tabs)/(manhwa)' />
            <TabTrigger name='search' href='/(auth)/(tabs)/(search)' />
          </TabList>
        </Tabs>
      </WebShell>
    </TabBarTopProvider>
  );
}
