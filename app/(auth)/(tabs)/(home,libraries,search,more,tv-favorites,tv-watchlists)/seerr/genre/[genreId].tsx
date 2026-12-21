import { useLocalSearchParams } from "expo-router";
import { Platform } from "react-native";
import { GenreScreen } from "@/features/search/GenreScreen";
import { TVSeerrTitlesHeading } from "@/features/seerr/tv/TVSeerrTitlesHeading";
import { TVSeerrTitlesPage } from "@/features/seerr/tv/TVSeerrTitlesPage";
import type { DiscoverSliderType } from "@/features/seerr/types";

export default function SeerrGenrePage() {
  const local = useLocalSearchParams();
  const { genreId, name, type } = local as unknown as {
    genreId: string;
    name: string;
    type: DiscoverSliderType;
  };
  // The phone's page scrolls posters no remote can reach.
  if (Platform.isTV)
    return (
      <TVSeerrTitlesPage
        source={{ kind: "genre", type, id: genreId }}
        heading={<TVSeerrTitlesHeading text={name} />}
      />
    );
  // Tide's grid, with an order and the request sheet.
  return <GenreScreen />;
}
