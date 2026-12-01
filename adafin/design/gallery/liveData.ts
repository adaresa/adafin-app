import { getLibraryApi, getShowApi } from "@jellyfin/sdk/lib/utils/api";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { apiAtom, userAtom } from "@/utils/atoms/api";

/**
 * The signed-in server's resume, next up and latest items, for the gallery's
 * live cards and the glass demo's backdrop. One query, shared by both.
 */
export const useGalleryVideo = () => {
  const api = useAtomValue(apiAtom);
  const user = useAtomValue(userAtom);
  return useQuery({
    queryKey: ["adafin", "designGallery", user?.Id],
    enabled: Boolean(api && user?.Id),
    queryFn: async () => {
      const images = ["Primary", "Backdrop", "Thumb"] as const;
      const [resume, nextUp, latest] = await Promise.all([
        getLibraryApi(api!).getResumeItems({
          userId: user!.Id,
          includeItemTypes: ["Movie", "Episode"],
          enableImageTypes: [...images],
          limit: 4,
        }),
        getShowApi(api!).getNextUp({
          userId: user!.Id,
          enableImageTypes: [...images],
          limit: 3,
        }),
        getLibraryApi(api!).getLatestMedia({
          userId: user!.Id,
          enableImageTypes: [...images],
          limit: 6,
        }),
      ]);
      return {
        resume: resume.data.Items ?? [],
        nextUp: nextUp.data.Items ?? [],
        latest: latest.data ?? [],
      };
    },
  });
};
