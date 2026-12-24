import { TideIcon, type TideIconName } from "@/design/components/TideIcon";
import css from "./WebPlayer.module.css";

export interface FlashOf {
  /** A new one each time, so the same act twice shows twice. */
  id: number;
  icon: TideIconName;
  text?: string;
}

/** What a key or a click just did, for as long as it takes to see it. */
export function Flash({ flash }: { flash: FlashOf | null }) {
  if (!flash) return null;
  return (
    <div
      key={flash.id}
      className={`${css.flash} ${flash.icon === "backward" ? css.left : flash.icon === "forward" ? css.right : ""}`}
      aria-hidden
    >
      <TideIcon name={flash.icon} size={40} />
      {flash.text ? <span>{flash.text}</span> : null}
    </div>
  );
}
