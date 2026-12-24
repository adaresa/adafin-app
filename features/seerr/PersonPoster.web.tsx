import type { Href } from "expo-router";
import { CardImage } from "@/design/components/CardImage";
import { aspect } from "@/design/space";
import { seerrTabGroup } from "@/features/seerr/navigation";
import { useSeerr } from "@/features/seerr/useSeerr";
import { WebLink } from "@/features/shell/WebLink";
import useRouter from "@/hooks/useAppRouter";
import { useTabGroup } from "@/hooks/useTabGroup";
import { SEERR_POSTER_SIZE } from "@/utils/media/fromSeerr";
import css from "./PersonPoster.module.css";

/** Someone in a Seerr title's cast; opens their page. */
export default function PersonPoster({
  id,
  posterPath,
  name,
  subName,
}: {
  id: string;
  posterPath?: string | null;
  name: string;
  subName?: string;
}) {
  const { seerrApi } = useSeerr();
  const router = useRouter();
  const from = seerrTabGroup(useTabGroup());
  if (!from) return null;
  const href = `/(auth)/(tabs)/${from}/seerr/person/${id}` as Href;
  return (
    <WebLink
      href={href}
      classes={css.person}
      aria-label={[name, subName].filter(Boolean).join(", ")}
      onPress={() => router.push(href)}
    >
      <CardImage
        image={{
          uri: posterPath
            ? seerrApi?.imageProxy(posterPath, SEERR_POSTER_SIZE)
            : undefined,
          aspect: aspect.poster,
          fit: "fill",
        }}
        placeholder={name}
      />
      <span className={css.name}>{name}</span>
      {subName ? <span className={css.part}>{subName}</span> : null}
    </WebLink>
  );
}
