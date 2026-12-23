import type { BaseItemPerson } from "@jellyfin/sdk/lib/generated-client/models";
import { useAtomValue } from "jotai";
import { apiAtom } from "@/providers/JellyfinProvider";
import { getItemImageUrl } from "@/utils/jellyfin/image/getItemImageUrl";
import { TV_PERSON_PHOTO, TVPersonCard } from "./TVPersonCard";

export interface TVActorCardProps {
  person: Pick<BaseItemPerson, "Id" | "Name" | "Role" | "PrimaryImageTag">;
  onPress: () => void;
}

/** TVPersonCard for someone the library knows. */
export function TVActorCard({ person, onPress }: TVActorCardProps) {
  const api = useAtomValue(apiAtom);
  return (
    <TVPersonCard
      name={person.Name ?? ""}
      role={person.Role}
      imageUrl={getItemImageUrl(api, person, "primary", {
        width: TV_PERSON_PHOTO,
        height: TV_PERSON_PHOTO,
      })}
      onPress={onPress}
    />
  );
}
