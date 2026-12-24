import { Redirect, Slot, usePathname } from "expo-router";
import { useAtomValue } from "jotai";
import { manhwaTabVisibleAtom } from "@/features/manhwa/session/state";
import { sectionOf } from "@/features/settings/web/pages";
import { SettingsFrame } from "@/features/settings/web/SettingsFrame";
import { SETTINGS_HREF } from "@/features/shell/routes";
import { WebShell } from "@/features/shell/WebShell";

/** Account and settings in a browser: pages under the same bar, their sections down the side. */
export default function AccountLayout() {
  const path = usePathname();
  const read = useAtomValue(manhwaTabVisibleAtom);
  return (
    <WebShell read={read}>
      <SettingsFrame>
        {sectionOf(path) ? <Slot /> : <Redirect href={SETTINGS_HREF} />}
      </SettingsFrame>
    </WebShell>
  );
}
