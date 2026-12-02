import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { personRoles } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";

/**
 * A person on Seerr, for the phone's page and the TV's alike: who they are,
 * and the titles they played in, the best known first, each once.
 */
export const useSeerrPerson = (personId: string | undefined) => {
  const { seerrApi } = useSeerr();

  const { data } = useQuery({
    queryKey: ["seerr", "person", personId],
    queryFn: async () => ({
      details: await seerrApi?.personDetails(personId!),
      combinedCredits: await seerrApi?.personCombinedCredits(personId!),
    }),
    enabled: !!seerrApi && !!personId,
  });

  const roles = useMemo(
    () => personRoles(data?.combinedCredits?.cast),
    [data?.combinedCredits],
  );

  return { details: data?.details, roles };
};
