import type { ReactNode } from "react";
import { HeaderButtonGroup } from "@/components/common/HeaderButton";
import { AccountButton } from "./AccountButton";

// The layout's display options style a library list the phone's Watch root
// does not show, so they are ignored.
export function WatchHeaderButtons(_props: { options?: ReactNode }) {
  return (
    <HeaderButtonGroup>
      <AccountButton />
    </HeaderButtonGroup>
  );
}
