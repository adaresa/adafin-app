import { Redirect, useSegments } from "expo-router";
import { TabList, TabSlot, Tabs, TabTrigger } from "expo-router/ui";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  HOME_HREF,
  READ_HREF,
  SEARCH_HREF,
  WATCH_HREF,
} from "@/features/shell/routes";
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
    return <Redirect href={HOME_HREF} />;
  }
  return (
    <TabBarTopProvider>
      <WebShell read={read}>
        {/* Back goes to the tab before, as from any page. */}
        <Tabs style={{ flex: 1 }} options={{ backBehavior: "fullHistory" }}>
          <TabSlot />
          {/* The bar is `WebShell`'s: this only names the tabs. */}
          <TabList style={{ display: "none" }}>
            <TabTrigger name='home' href={HOME_HREF} />
            <TabTrigger name='watch' href={WATCH_HREF} />
            <TabTrigger name='read' href={READ_HREF} />
            <TabTrigger name='search' href={SEARCH_HREF} />
          </TabList>
        </Tabs>
      </WebShell>
    </TabBarTopProvider>
  );
}
