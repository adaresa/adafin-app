import type { ImageProps } from "expo-image";
import { Image } from "@/components/common/ServerImage";

// Keyed on its source: expo-image would keep the previous picture while a new one loads, or when it fails.
export function ArtworkImage({ source, ...props }: ImageProps) {
  const uri =
    typeof source === "string"
      ? source
      : source && !Array.isArray(source) && typeof source === "object"
        ? (source as { uri?: string }).uri
        : undefined;
  return <Image source={source} recyclingKey={uri} {...props} />;
}
