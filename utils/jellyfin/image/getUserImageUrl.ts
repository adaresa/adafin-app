import { Configuration } from "@jellyfin/sdk/lib/generated-client/configuration";
import { ImageUrlsApi } from "@jellyfin/sdk/lib/utils/api/image-urls-api";

export const getUserImageUrl = ({
  serverAddress,
  userId,
  primaryImageTag,
  width = 280,
}: {
  serverAddress: string;
  userId: string;
  primaryImageTag?: string | null;
  width?: number;
}): string | null => {
  if (!primaryImageTag) {
    return null;
  }

  // Login can display public user images before an authenticated Api exists.
  const images = new ImageUrlsApi(
    new Configuration({ basePath: serverAddress }),
  );
  return (
    images.getUserImageUrl(
      { Id: userId, PrimaryImageTag: primaryImageTag },
      { quality: 90, width },
    ) ?? null
  );
};
