import { useQuery } from "@tanstack/react-query";
import { isAxiosError } from "axios";
import { useAtomValue } from "jotai";
import { apiAtom } from "@/providers/JellyfinProvider";
import { isMenuLink, type MenuLink } from "@/utils/customLinks";

/** The admin's `menuLinks` from the web config that can be drawn as rows. */
export const useMenuLinks = () => {
  const api = useAtomValue(apiAtom);

  return useQuery({
    queryKey: ["menuLinks", api?.basePath],
    queryFn: async (): Promise<MenuLink[]> => {
      let response: { data?: { menuLinks?: unknown } };
      try {
        response = await api!.axiosInstance.get(
          `${api!.basePath}/web/config.json`,
        );
      } catch (error) {
        // Web client off (hostwebclient=false, common behind a proxy): no
        // links, not a failure to retry and report.
        if (isAxiosError(error) && error.response?.status === 404) return [];
        throw error;
      }
      const links = response?.data?.menuLinks;
      return Array.isArray(links) ? links.filter(isMenuLink) : [];
    },
    enabled: Boolean(api),
  });
};
