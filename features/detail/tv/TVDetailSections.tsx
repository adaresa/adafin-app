import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useCallback } from "react";
import { getItemNavigation } from "@/components/common/TouchableItemRouter";
import { TVSimilarItems } from "@/components/TVSimilarItems";
import {
  TVCastCrewText,
  TVCastSection,
  TVCollectionsSection,
} from "@/components/tv";
import { useTVCast } from "@/components/tv/useTVCast";
import { useScaledTVSizes } from "@/constants/TVSizes";
import useRouter from "@/hooks/useAppRouter";
import { useItemCollections } from "@/hooks/useItemCollections";
import { useOfflineMode } from "@/providers/OfflineModeProvider";

// One shared empty array, so the memoized section doesn't get a new one each render.
const EMPTY_COLLECTIONS: BaseItemDto[] = [];

/** Under every title: its cast, its collections, who made it, and what is like it. */
export function TVDetailSections({ item }: { item: BaseItemDto }) {
  const router = useRouter();
  const isOffline = useOfflineMode();
  const margin = useScaledTVSizes().padding.horizontal;
  const { cards, castInText } = useTVCast(item);
  // A download has no server to ask, and a Program is not a library item.
  const { data: collections = EMPTY_COLLECTIONS } = useItemCollections(
    item.Id,
    !isOffline && item.Type !== "Program",
  );

  const openPerson = useCallback(
    (personId: string) => {
      // Encoded, a server id stays one path segment.
      router.push(`/(auth)/persons/${encodeURIComponent(personId)}`);
    },
    [router],
  );
  const openCollection = useCallback(
    (collection: BaseItemDto) => {
      if (!collection.Id) return;
      router.push(getItemNavigation(collection, "(home)") as any);
    },
    [router],
  );

  return (
    <>
      <TVCastSection
        cast={cards}
        onActorPress={openPerson}
        horizontalPadding={margin}
      />
      {/* Gated here too: a disabled query still hands back what it cached online. */}
      {!isOffline ? (
        <TVCollectionsSection
          collections={collections}
          onCollectionPress={openCollection}
          horizontalPadding={margin}
        />
      ) : null}
      <TVCastCrewText
        people={item.People}
        onPersonPress={isOffline ? undefined : openPerson}
        showCast={castInText}
      />
      {/* Last, as on the phone. */}
      {!isOffline ? (
        <TVSimilarItems item={item} horizontalPadding={margin} />
      ) : null}
    </>
  );
}
