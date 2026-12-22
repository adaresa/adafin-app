import { Platform } from "react-native";
import { SeerrTitleScreen } from "@/features/seerr/SeerrTitleScreen";
import { TVSeerrPage } from "@/features/seerr/tv";

export default function SeerrTitlePage() {
  return Platform.isTV ? <TVSeerrPage /> : <SeerrTitleScreen />;
}
