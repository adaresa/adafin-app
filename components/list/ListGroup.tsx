import React, { Children, type PropsWithChildren, type ReactNode } from "react";
import { StyleSheet, View, type ViewProps } from "react-native";
import { tide } from "@/design/colors";
import { TideText } from "@/design/components/TideText";
import { hairline, layout, radii } from "@/design/space";

interface Props extends ViewProps {
  title?: string | null | undefined;
  /** A line under the group; a string is drawn as a quiet hint. */
  description?: ReactNode;
}

/** A card of rows with hairlines between them, as on the account sheet. */
export const ListGroup: React.FC<PropsWithChildren<Props>> = ({
  title,
  children,
  description,
  ...props
}) => {
  const rows = Children.toArray(children);

  return (
    <View {...props}>
      {title ? (
        <TideText
          variant='secondary'
          color='text2'
          style={styles.title}
          accessibilityRole='header'
        >
          {title}
        </TideText>
      ) : null}
      <View style={styles.card}>
        {rows.map((row, index) => (
          <View key={React.isValidElement(row) ? row.key : index}>
            {index > 0 ? <View style={styles.separator} /> : null}
            {row}
          </View>
        ))}
      </View>
      {description ? (
        <View style={styles.description}>
          {typeof description === "string" ? (
            <TideText variant='caption' color='text3'>
              {description}
            </TideText>
          ) : (
            description
          )}
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  title: {
    marginLeft: 4,
    marginBottom: layout.sectionGapBelow,
    fontWeight: "500",
  },
  card: {
    borderRadius: radii.group,
    backgroundColor: tide.surface,
    borderWidth: hairline.width,
    borderColor: hairline.color,
    overflow: "hidden",
  },
  separator: {
    height: hairline.width,
    backgroundColor: hairline.color,
    marginLeft: 16,
  },
  description: { marginTop: 8, marginHorizontal: 4 },
});
