import { useLocalSearchParams } from "expo-router";
import { TVAdvancedPage } from "@/features/settings/tv/TVAdvancedPage";

export default function TVAdvancedSettingsScreen() {
  const { page } = useLocalSearchParams<{ page: string }>();
  return <TVAdvancedPage page={page} />;
}
