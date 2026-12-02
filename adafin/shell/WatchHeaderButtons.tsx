import type { ReactNode } from "react";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { AccountButton } from "./AccountButton";

/**
 * The Watch root's header buttons: the account avatar.
 *
 * The layout hands over its display options (row or list, poster or cover);
 * they style a library list the phone's Watch root does not show, so the
 * prop is ignored.
 */
export function WatchHeaderButtons(_props: { options?: ReactNode }) {
  return (
    <HeaderButtonGroup>
      <AccountButton />
    </HeaderButtonGroup>
  );
}
