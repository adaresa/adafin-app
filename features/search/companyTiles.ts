import { COMPANY_LOGO_IMAGE_FILTER } from "@/features/seerr/data";
import type { SeerrApi } from "@/features/seerr/useSeerr";
import type { GenreTileModel } from "./GenreShelf";

/** Studios or networks as tiles, their logos in white as Seerr draws them. */
export const companyTiles = (
  companies: { id: number; name: string; image: string }[],
  api: Pick<SeerrApi, "imageProxy"> | undefined,
): GenreTileModel[] =>
  companies.map(({ id, name, image }) => ({
    key: String(id),
    name,
    image: { uri: api?.imageProxy(image, COMPANY_LOGO_IMAGE_FILTER) },
    logo: true,
  }));
