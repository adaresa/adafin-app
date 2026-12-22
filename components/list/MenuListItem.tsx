import { useMemo } from "react";
import {
  type OptionGroup,
  PlatformDropdown,
} from "@/components/PlatformDropdown";
import { SettingValue } from "@/features/settings/SettingValue";
import { ListItem } from "./ListItem";

/** A row of a `ListGroup` that shows its value and opens a menu to change it. */
export function MenuListItem({
  title,
  value,
  groups,
}: {
  title: string;
  value: string;
  /** Memoised by the caller: the menu compares them by reference. */
  groups: OptionGroup[];
}) {
  const trigger = useMemo(() => <SettingValue label={value} />, [value]);
  return (
    <ListItem title={title}>
      <PlatformDropdown groups={groups} trigger={trigger} title={title} />
    </ListItem>
  );
}
