import type { ReactNode } from "react";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { AccountButton } from "./AccountButton";

/**
 * The Watch root's header buttons (mockup A, Watch): the account avatar.
 *
 * M10 moved Favorites into the root's chips. Upstream's layout still hands
 * over its display options (row or list, poster or cover); they styled the
 * library list the phone's Watch root no longer shows, so they are not drawn.
 * The prop stays so the layout, an upstream file, needs no change.
 */
export function WatchHeaderButtons(_props: { options?: ReactNode }) {
  return (
    <HeaderButtonGroup>
      <AccountButton />
    </HeaderButtonGroup>
  );
}
