import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { WebCard } from "@/features/home/WebCard";
import { canRequest } from "@/features/seerr/requests";
import { MediaType, type MovieResult } from "@/features/seerr/types";
import { useSeerr } from "@/features/seerr/useSeerr";
import type { CardModel } from "@/utils/media/cardModel";
import { requestTone } from "./requestStatus";
import css from "./WebRequestCard.module.css";

/** Whoever sees manhwa to add may ask for it; Seerr says it for films and shows apart. */
const mayRequest = (card: CardModel, permissions: number) =>
  card.kind === "manhwa" ||
  canRequest(
    {
      mediaType: card.kind === "movie" ? MediaType.MOVIE : MediaType.TV,
    } as MovieResult,
    permissions,
  );

/** A poster in a browser. One that can be requested has a plus on it, or where its request stands. */
export function WebRequestCard({
  card,
  fill = false,
  onPress,
}: {
  card: CardModel;
  /** Fills its place in a grid; otherwise it has a row card's width. */
  fill?: boolean;
  onPress?: (card: CardModel) => void;
}) {
  const { seerrUser } = useSeerr();
  const { request } = card;
  if (!request) {
    return <WebCard card={card} shape='poster' fill={fill} onPress={onPress} />;
  }
  const { state, label, detail } = request;
  return (
    <div className={css.cell}>
      <WebCard
        card={{ ...card, subtitle: detail }}
        shape='poster'
        fill={fill}
        onPress={onPress}
      />
      {state !== "none" ? (
        <span className={`${css.mark} ${css[requestTone(state)]}`} aria-hidden>
          {label}
        </span>
      ) : mayRequest(card, seerrUser?.permissions ?? 0) ? (
        <span className={css.add} aria-hidden>
          <TideIcon name='add' size={18} color={tide.text} />
        </span>
      ) : null}
    </div>
  );
}
