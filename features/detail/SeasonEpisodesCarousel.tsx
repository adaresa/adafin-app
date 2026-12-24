import type { BaseItemDto } from "@jellyfin/sdk/lib/generated-client/models";
import { useMemo } from "react";
import { View, type ViewStyle } from "react-native";
import type { CardData } from "@/components/cards/CardData";
import { CardPill } from "@/components/cards/CardPill";
import { CardRow } from "@/components/cards/CardRow";
import useRouter from "@/hooks/useAppRouter";
import { useEpisodeAirLabels } from "@/hooks/useEpisodeAirLabels";
import { useSiblingEpisodes } from "./useSiblingEpisodes";

interface Props {
  item?: BaseItemDto | null;
  loading?: boolean;
  style?: ViewStyle;
  containerStyle?: ViewStyle;
}

export const SeasonEpisodesCarousel: React.FC<Props> = ({
  item,
  loading,
  style,
  containerStyle,
}) => {
  const router = useRouter();
  const { data: episodes, isPending } = useSiblingEpisodes(item);

  // An episode with no file says so, rather than looking like one that plays.
  const { availabilityLabel } = useEpisodeAirLabels();
  const slots = useMemo(() => {
    const episodeById = new Map(episodes?.map((e) => [e.Id, e]));
    return {
      overlay: (card: CardData) => {
        const label = availabilityLabel(episodeById.get(card.id));
        return label ? <CardPill label={label} /> : null;
      },
    };
  }, [episodes, availabilityLabel]);

  // Without a season there is nothing to ask for, and the row would wait for ever.
  if (!loading && item && !item.SeasonId) return null;

  return (
    <View style={[containerStyle, style]}>
      <CardRow
        kind='wide'
        items={episodes ?? []}
        slots={slots}
        useEpisodePoster
        loading={loading || isPending}
        // Everything but the episode being viewed is faded back.
        selectedId={item?.Id}
        scrollToId={item?.Type === "Episode" ? item?.Id : null}
        // Swaps the item shown by the page rather than navigating.
        onPressItem={(episode) => router.setParams({ id: episode.Id })}
      />
    </View>
  );
};
