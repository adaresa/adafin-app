import { type Href, Link } from "expo-router";
import type { ComponentPropsWithoutRef, MouseEvent } from "react";

export interface WebLinkProps
  extends Omit<
    ComponentPropsWithoutRef<"a">,
    "href" | "onClick" | "className"
  > {
  href: Href;
  /** Its CSS classes. Not `className`: NativeWind turns that into a style on any component of ours. */
  classes?: string;
  /** What a plain click does instead of opening the address: play a film, or go through the app's router. */
  onPress?: () => void;
}

/** A plain click, as opposed to one that asks for a new tab or window. */
const isPlain = (event: MouseEvent) =>
  event.button === 0 &&
  !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);

type AnchorProps = Omit<ComponentPropsWithoutRef<"a">, "className"> & {
  classes?: string;
  onPress?: unknown;
};

/** `Link` adds its `onPress` for the phone's sake, which no element of a page knows. */
function Anchor({ classes, onPress: _, children, ...anchor }: AnchorProps) {
  return (
    <a {...anchor} className={classes}>
      {children}
    </a>
  );
}

/** A real link: it can be opened in a new tab, copied and seen in the status bar. */
export function WebLink({
  href,
  classes,
  onPress,
  children,
  ...anchor
}: WebLinkProps) {
  return (
    <Link href={href} asChild>
      <Anchor
        {...anchor}
        classes={classes}
        onClick={(event: MouseEvent) => {
          if (!onPress || !isPlain(event)) return;
          event.preventDefault();
          onPress();
        }}
      >
        {children}
      </Anchor>
    </Link>
  );
}
