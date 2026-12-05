import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { Upcoming } from "@/components/upcoming/Upcoming";

// Not `Upcoming.tv`: a TV build resolves that suffix first, for the phone's import too.
const TVUpcoming = Platform.isTV
  ? require("@/components/upcoming/TVUpcoming").TVUpcoming
  : null;

export default function UpcomingPage() {
  const { parentId } = useLocalSearchParams<{ parentId?: string }>();
  if (TVUpcoming) return <TVUpcoming parentId={parentId} />;
  return <Upcoming parentId={parentId} />;
}
