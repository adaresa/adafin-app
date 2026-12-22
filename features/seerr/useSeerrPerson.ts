import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { personRoles } from "@/features/seerr/person";
import { useSeerr } from "@/features/seerr/useSeerr";

export const useSeerrPerson = (personId: string | undefined) => {
  const { seerrApi } = useSeerr();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["seerr", "person", personId],
    queryFn: async () => ({
      details: await seerrApi?.personDetails(personId!),
      combinedCredits: await seerrApi?.personCombinedCredits(personId!),
    }),
    enabled: !!seerrApi && !!personId,
    // The default's waits keep the page grey for seven seconds before it says so.
    retry: 1,
  });

  const roles = useMemo(
    () => personRoles(data?.combinedCredits?.cast),
    [data?.combinedCredits],
  );

  return {
    details: data?.details,
    roles,
    isLoading,
    failed: isError && !data,
    refetch,
  };
};
