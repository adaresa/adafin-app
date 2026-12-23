import { Platform } from "react-native";
import { TVShowScreen } from "@/features/detail/tv/TVShowScreen";
import { ShowDetailScreen } from "@/features/detail/video/ShowDetailScreen";

export default Platform.isTV ? TVShowScreen : ShowDetailScreen;
