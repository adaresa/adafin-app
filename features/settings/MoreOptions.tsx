import { type PropsWithChildren, useState } from "react";
import { StyleSheet, View } from "react-native";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import { tide } from "@/design/colors";
import { TideIcon } from "@/design/components/TideIcon";

/** A row that opens what few people need, on the page it belongs to. */
export function MoreOptions({
  label,
  startsOpen = false,
  children,
}: PropsWithChildren<{
  label: string;
  /** For something inside that is already in use. */
  startsOpen?: boolean;
}>) {
  const [open, setOpen] = useState(startsOpen);
  return (
    <View style={styles.block}>
      <ListGroup>
        <ListItem
          title={label}
          onPress={() => setOpen(!open)}
          accessibilityState={{ expanded: open }}
        >
          <View style={open ? styles.turned : null}>
            <TideIcon name='chevronDown' size={14} color={tide.text3} />
          </View>
        </ListItem>
      </ListGroup>
      {open ? children : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: 14 },
  turned: { transform: [{ rotate: "180deg" }] },
});
