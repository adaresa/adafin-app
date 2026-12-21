import { useLocalSearchParams } from "expo-router";
import { genreMediaOf } from "./genres";
import { SeerrBrowse } from "./SeerrBrowse";

/** One genre's films or shows from Seerr. */
export function GenreScreen() {
  const params = useLocalSearchParams<{
    genreId: string;
    name?: string;
    type?: string;
  }>();
  return (
    <SeerrBrowse
      name={params.name ?? ""}
      media={genreMediaOf(params.type)}
      scope={{ genre: params.genreId }}
    />
  );
}
