import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { SeerrPersonScreen } from "@/features/seerr/SeerrPersonScreen";
import { TVSeerrPersonPage } from "@/features/seerr/tv/TVSeerrPersonPage";

export default function SeerrPersonPage() {
  const { personId } = useLocalSearchParams() as { personId: string };
  // The phone's page scrolls posters no remote can reach.
  return Platform.isTV ? (
    <TVSeerrPersonPage personId={personId} />
  ) : (
    <SeerrPersonScreen personId={personId} />
  );
}
