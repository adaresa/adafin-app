import { useLocalSearchParams } from "expo-router";
import { PersonPage } from "@/features/detail/PersonPage.web";

export default function Page() {
  const { personId } = useLocalSearchParams<{ personId: string }>();
  return <PersonPage key={personId} personId={personId} />;
}
