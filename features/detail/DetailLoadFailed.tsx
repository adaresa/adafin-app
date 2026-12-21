import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { tide } from "@/design/colors";
import { EmptyState } from "@/design/components/EmptyState";

/** In place of a title's page that could not be loaded, or is gone from the server. */
export function DetailLoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={styles.page}>
      <EmptyState
        title={t("item_card.could_not_load_item")}
        action={{ label: t("home.retry"), onPress: onRetry }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, justifyContent: "center", backgroundColor: tide.bg },
});
