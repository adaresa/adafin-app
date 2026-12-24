import { memo } from "react";
import { Image } from "@/components/common/ServerImage";
import { useAdmittedSource } from "@/design/components/CardImage";
import { WebStrip } from "@/features/home/WebStrip";
import { POSTER_PLACEHOLDER } from "@/features/seerr/SeerrApi";
import type { GenreShelfProps, GenreTileModel } from "./GenreShelf";
import css from "./GenreShelf.module.css";
import { WebSection } from "./WebSection";

export type { GenreShelfProps, GenreTileModel } from "./GenreShelf";

const SKELETON_TILES = 8;
const FILL = { position: "absolute", inset: 0 } as const;
const LOGO = { width: "66%", height: "46%" } as const;
/** A cover's faces are in its upper half, its title at the bottom. */
const COVER_POSITION = { top: "25%", left: "50%" } as const;

/** A row of genres, studios or networks in a browser. */
export const GenreShelf = memo(function GenreShelf({
  title,
  tiles,
  onOpen,
}: GenreShelfProps) {
  if (tiles.length === 0) return null;
  return (
    <WebSection title={title}>
      <WebStrip count={tiles.length}>
        {tiles.map((tile) => (
          <GenreTile
            key={tile.key}
            tile={tile}
            onPress={() => onOpen(tile.key)}
          />
        ))}
      </WebStrip>
    </WebSection>
  );
});

function GenreTile({
  tile: { name, image, cover, logo },
  onPress,
}: {
  tile: GenreTileModel;
  onPress: () => void;
}) {
  const { source, failed, setFailed } = useAdmittedSource({
    aspect: 16 / 9,
    fit: "fill",
    // The placeholder is a poster's: here the name stands alone.
    ...(image?.uri === POSTER_PLACEHOLDER ? undefined : image),
  });
  return (
    <button
      type='button'
      className={css.tile}
      aria-label={name}
      onClick={onPress}
    >
      {source && !failed ? (
        <Image
          source={source}
          style={logo ? LOGO : FILL}
          contentFit={logo ? "contain" : "cover"}
          contentPosition={cover ? COVER_POSITION : "center"}
          onError={() => setFailed(true)}
          cachePolicy='memory-disk'
          transition={150}
        />
      ) : null}
      {logo ? null : (
        <span className={`${css.scrim} ${cover ? css.dark : ""}`} />
      )}
      {logo && source && !failed ? null : (
        <span className={css.name}>{name}</span>
      )}
    </button>
  );
}

export function GenreShelfSkeleton() {
  return (
    <div className={css.loading} aria-hidden>
      {Array.from({ length: SKELETON_TILES }, (_, index) => (
        <span key={index} className={css.block} />
      ))}
    </div>
  );
}
