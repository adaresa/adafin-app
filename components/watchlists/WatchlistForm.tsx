import { HeaderHeightContext } from "expo-router/react-navigation";
import { type ReactNode, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SettingSwitch } from "@/components/common/SettingSwitch";
import { ListGroup } from "@/components/list/ListGroup";
import { ListItem } from "@/components/list/ListItem";
import {
  watchlistItemTypes,
  watchlistSortOptions,
} from "@/components/watchlists/watchlistOptions";
import { tide } from "@/design/colors";
import { Button } from "@/design/components/Button";
import { Chip } from "@/design/components/Chip";
import { TextField } from "@/design/components/TextField";
import { TideText } from "@/design/components/TideText";
import { layout } from "@/design/space";
import type {
  StreamystatsWatchlist,
  StreamystatsWatchlistAllowedItemType,
  StreamystatsWatchlistSortOrder,
} from "@/utils/streamystats/types";

/** Form state; when `watchlist` is given, the form is reset to it each time it changes. */
export function useWatchlistForm(watchlist?: StreamystatsWatchlist | null) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [allowedItemType, setAllowedItemType] =
    useState<StreamystatsWatchlistAllowedItemType>(null);
  const [defaultSortOrder, setDefaultSortOrder] =
    useState<StreamystatsWatchlistSortOrder>("custom");

  useEffect(() => {
    if (watchlist) {
      setName(watchlist.name);
      setDescription(watchlist.description ?? "");
      setIsPublic(watchlist.isPublic);
      setAllowedItemType(
        (watchlist.allowedItemType as StreamystatsWatchlistAllowedItemType) ??
          null,
      );
      setDefaultSortOrder(
        (watchlist.defaultSortOrder as StreamystatsWatchlistSortOrder) ??
          "custom",
      );
    }
  }, [watchlist]);

  return {
    name,
    setName,
    description,
    setDescription,
    isPublic,
    setIsPublic,
    allowedItemType,
    setAllowedItemType,
    defaultSortOrder,
    setDefaultSortOrder,
  };
}

interface WatchlistFormProps {
  form: ReturnType<typeof useWatchlistForm>;
  autoFocus?: boolean;
  onSubmit: () => void;
  pending: boolean;
  submitLabel: string;
}

/** The caption above a field or a row of choices. */
function Captioned({
  title,
  field = false,
  children,
}: {
  title: string;
  /** A field says its own name to a screen reader. */
  field?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={styles.captioned}>
      <TideText
        variant='secondary'
        color='text2'
        accessibilityRole='header'
        accessibilityElementsHidden={field}
        importantForAccessibility={field ? "no" : "auto"}
      >
        {title}
      </TideText>
      {children}
    </View>
  );
}

function Choice<Value extends string | null>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
}) {
  return (
    <Captioned title={title}>
      <View style={styles.chips}>
        {options.map((option) => (
          <Chip
            key={option.value ?? "all"}
            label={option.label}
            selected={option.value === value}
            onPress={() => onChange(option.value)}
          />
        ))}
      </View>
    </Captioned>
  );
}

export function WatchlistForm({
  form,
  autoFocus,
  onSubmit,
  pending,
  submitLabel,
}: WatchlistFormProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;

  return (
    <KeyboardAvoidingView
      behavior='padding'
      // iOS makes room itself, below. Android's page starts under its header,
      // which the view can't see.
      enabled={Platform.OS === "android"}
      keyboardVerticalOffset={headerHeight}
      style={styles.page}
    >
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: insets.bottom + 20 },
        ]}
        keyboardShouldPersistTaps='handled'
        automaticallyAdjustKeyboardInsets
      >
        <Captioned field title={t("watchlists.name_label")}>
          <TextField
            label={t("watchlists.name_label")}
            example=''
            value={form.name}
            onChangeText={form.setName}
            autoCapitalize='sentences'
            autoCorrect
            autoFocus={autoFocus}
            returnKeyType='done'
          />
        </Captioned>
        <Captioned field title={t("watchlists.description_label")}>
          <TextField
            label={t("watchlists.description_label")}
            example={t("watchlists.description_optional")}
            value={form.description}
            onChangeText={form.setDescription}
            autoCapitalize='sentences'
            autoCorrect
            multiline
          />
        </Captioned>
        <Choice
          title={t("watchlists.allowed_type_label")}
          options={watchlistItemTypes(t)}
          value={form.allowedItemType}
          onChange={form.setAllowedItemType}
        />
        <Choice
          title={t("watchlists.sort_order_label")}
          options={watchlistSortOptions(t)}
          value={form.defaultSortOrder}
          onChange={form.setDefaultSortOrder}
        />
        <ListGroup>
          <ListItem
            title={t("watchlists.is_public_label")}
            subtitle={t("watchlists.is_public_description")}
          >
            <SettingSwitch
              value={form.isPublic}
              onValueChange={form.setIsPublic}
              accessibilityLabel={t("watchlists.is_public_label")}
            />
          </ListItem>
        </ListGroup>
        <Button
          label={submitLabel}
          onPress={onSubmit}
          disabled={!form.name.trim()}
          loading={pending}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: tide.sheet },
  content: { padding: layout.screenMargin, gap: 28 },
  captioned: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
});
