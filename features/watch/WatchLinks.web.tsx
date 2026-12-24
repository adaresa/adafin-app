import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";
import { WebLink } from "@/features/shell/WebLink";
import type { WatchLinksProps } from "./WatchLinks";
import css from "./WatchLinks.module.css";

export type { WatchLink } from "./WatchLinks";

/** Watch's other places as one row of links, as wide as their words. */
export function WatchChips({ links, onOpen }: WatchLinksProps) {
  return (
    <nav className={css.links}>
      {links.map((link) => (
        <WebLink
          key={link.key}
          href={link.href}
          classes={css.link}
          onPress={() => onOpen(link.href)}
        >
          <TideIcon name={link.icon} size={18} color={tide.text2} />
          {link.label}
        </WebLink>
      ))}
    </nav>
  );
}

export const WatchLibraries = WatchChips;
