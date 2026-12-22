import { KefinTweaksSettings } from "@/features/settings/KefinTweaks";
import { SettingsPage } from "@/features/settings/SettingsPage";

export default function KefinTweaksPage() {
  return (
    <SettingsPage title='KefinTweaks'>
      <KefinTweaksSettings />
    </SettingsPage>
  );
}
