import { WebStrip } from "@/features/home/WebStrip";
import type { RequestShelfProps } from "./RequestShelf";
import { WebRequestCard } from "./WebRequestCard";
import { WebSection } from "./WebSection";

export type { RequestShelfProps } from "./RequestShelf";

/** A row of titles to request in a browser: a plus on what isn't here yet, or where its request stands. */
export function RequestShelf({
  title,
  cards,
  onPress,
  onSeeAll,
}: RequestShelfProps) {
  if (cards.length === 0) return null;
  return (
    <WebSection title={title} onSeeAll={onSeeAll}>
      <WebStrip count={cards.length}>
        {cards.map((card) => (
          <WebRequestCard key={card.id} card={card} onPress={onPress} />
        ))}
      </WebStrip>
    </WebSection>
  );
}
