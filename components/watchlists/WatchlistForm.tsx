import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { Text } from "@/components/common/Text";
import {
  watchlistItemTypes,
  watchlistSortOptions,
} from "@/components/watchlists/watchlistOptions";
import { tide } from "@/design/colors";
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
  submitIcon: ComponentProps<typeof Ionicons>["name"];
  submitLabel: string;
}

export function WatchlistForm({
  form,
  autoFocus,
  onSubmit,
  pending,
  submitIcon,
  submitLabel,
}: WatchlistFormProps) {
  const { t } = useTranslation();
  const itemTypes = watchlistItemTypes(t);
  const sortOptions = watchlistSortOptions(t);
  const insets = useSafeAreaInsets();
  const {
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
  } = form;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      className='flex-1'
      style={{ backgroundColor: "#171717" }}
    >
      <ScrollView
        className='flex-1'
        contentContainerStyle={{
          paddingBottom: insets.bottom + 20,
        }}
        keyboardShouldPersistTaps='handled'
      >
        <View className='px-4 py-4'>
          <Text className='text-sm font-medium text-neutral-400 mb-2'>
            {t("watchlists.name_label")} *
          </Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder={t("watchlists.name_placeholder")}
            placeholderTextColor='#6b7280'
            className='bg-neutral-800 text-white px-4 py-3 rounded-lg text-base'
            autoFocus={autoFocus}
          />
        </View>

        <View className='px-4 py-4'>
          <Text className='text-sm font-medium text-neutral-400 mb-2'>
            {t("watchlists.description_label")}
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder={t("watchlists.description_placeholder")}
            placeholderTextColor='#6b7280'
            className='bg-neutral-800 text-white px-4 py-3 rounded-lg text-base'
            multiline
            numberOfLines={3}
            textAlignVertical='top'
            style={{ minHeight: 80 }}
          />
        </View>

        <View className='px-4 py-4 flex-row items-center justify-between'>
          <View className='flex-1 mr-4'>
            <Text className='text-base font-medium text-white'>
              {t("watchlists.is_public_label")}
            </Text>
            <Text className='text-sm text-neutral-400 mt-1'>
              {t("watchlists.is_public_description")}
            </Text>
          </View>
          <Switch
            value={isPublic}
            onValueChange={setIsPublic}
            trackColor={{ false: "#374151", true: tide.accent }}
            thumbColor={isPublic ? tide.accentText : "#9ca3af"}
          />
        </View>

        <View className='px-4 py-4'>
          <Text className='text-sm font-medium text-neutral-400 mb-2'>
            {t("watchlists.allowed_type_label")}
          </Text>
          <View className='flex-row flex-wrap gap-2'>
            {itemTypes.map((type) => (
              <TouchableOpacity
                key={type.value ?? "all"}
                onPress={() => setAllowedItemType(type.value)}
                className={`px-4 py-2 rounded-lg ${allowedItemType === type.value ? "bg-purple-600" : "bg-neutral-800"}`}
              >
                <Text
                  className={
                    allowedItemType === type.value
                      ? "text-on-accent font-medium"
                      : "text-neutral-300"
                  }
                >
                  {type.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View className='px-4 py-4'>
          <Text className='text-sm font-medium text-neutral-400 mb-2'>
            {t("watchlists.sort_order_label")}
          </Text>
          <View className='flex-row flex-wrap gap-2'>
            {sortOptions.map((sort) => (
              <TouchableOpacity
                key={sort.value}
                onPress={() => setDefaultSortOrder(sort.value)}
                className={`px-4 py-2 rounded-lg ${defaultSortOrder === sort.value ? "bg-purple-600" : "bg-neutral-800"}`}
              >
                <Text
                  className={
                    defaultSortOrder === sort.value
                      ? "text-on-accent font-medium"
                      : "text-neutral-300"
                  }
                >
                  {sort.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        <View className='px-4 pt-4'>
          <Button
            onPress={onSubmit}
            disabled={!name.trim() || pending}
            className='py-3'
          >
            {pending ? (
              <ActivityIndicator color={tide.text2} />
            ) : (
              <View className='flex-row items-center'>
                <Ionicons
                  name={submitIcon}
                  size={20}
                  color={name.trim() ? tide.onAccent : tide.text2}
                />
                <Text
                  className={`${name.trim() ? "text-on-accent" : "text-neutral-400"} font-semibold text-base`}
                >
                  {submitLabel}
                </Text>
              </View>
            )}
          </Button>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
