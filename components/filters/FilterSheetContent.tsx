import { Ionicons } from "@expo/vector-icons";
import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import isEqual from "lodash/isEqual";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Input } from "@/components/common/Input";
import { useSheetContentPadding } from "@/components/common/SheetContent";
import { Text } from "@/components/common/Text";
import { FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS } from "@/constants/Values";

interface Props<T> {
  title: string;
  data: T[];
  initialValues: T[];
  set: (value: T[]) => void;
  renderItemLabel: (item: T) => string;
  multiple?: boolean;
  onClose: () => void;
}

const SEARCH_THRESHOLD = 15;
const ROW_RADIUS = 20;

// GlobalModal keeps its content as a static snapshot, so the selection lives here and goes back
// through `set`. The sheet measures the scrollable's content, not the view tree, so the title, count
// and search box are the list's header (beside it, the sheet opened too short).
export const FilterSheetContent = <T,>({
  title,
  data,
  initialValues,
  set,
  renderItemLabel,
  multiple = false,
  onClose,
}: Props<T>) => {
  const { t } = useTranslation();
  const padding = useSheetContentPadding();

  const [values, setValues] = useState<T[]>(initialValues);
  const [search, setSearch] = useState("");

  const showSearch = data.length > SEARCH_THRESHOLD;

  const filteredData = useMemo(() => {
    if (!search || !showSearch) return data;
    const query = search.toLowerCase();
    return data.filter((item) =>
      renderItemLabel(item).toLowerCase().includes(query),
    );
  }, [data, search, showSearch, renderItemLabel]);

  const select = (item: T) => {
    const selected = values.some((v) => isEqual(v, item));
    if (multiple) {
      const next = selected
        ? values.filter((v) => !isEqual(v, item))
        : values.concat(item);
      setValues(next);
      set(next);
    } else {
      if (!selected) {
        setValues([item]);
        set([item]);
      }
      setTimeout(() => onClose(), FILTER_SINGLE_CHOICE_CLOSE_DELAY_MS);
    }
  };

  return (
    <BottomSheetFlatList
      data={filteredData}
      keyExtractor={(item, index) => `${renderItemLabel(item)}-${index}`}
      keyboardShouldPersistTaps='handled'
      initialNumToRender={20}
      contentContainerStyle={padding}
      ListHeaderComponent={
        <>
          <Text className='font-bold text-2xl'>{title}</Text>
          <Text className='mb-2 text-neutral-500'>
            {t("search.x_items", { count: data.length })}
          </Text>
          {showSearch && (
            <Input
              placeholder={t("search.search")}
              className='my-2 border-neutral-800 border'
              value={search}
              onChangeText={setSearch}
              returnKeyType='done'
            />
          )}
        </>
      }
      ItemSeparatorComponent={() => (
        <View
          style={{ height: StyleSheet.hairlineWidth }}
          className='bg-neutral-700'
        />
      )}
      renderItem={({ item, index }) => {
        const selected = values.some((v) => isEqual(v, item));
        const isFirst = index === 0;
        const isLast = index === filteredData.length - 1;
        return (
          <TouchableOpacity
            onPress={() => select(item)}
            style={{
              borderTopLeftRadius: isFirst ? ROW_RADIUS : 0,
              borderTopRightRadius: isFirst ? ROW_RADIUS : 0,
              borderBottomLeftRadius: isLast ? ROW_RADIUS : 0,
              borderBottomRightRadius: isLast ? ROW_RADIUS : 0,
            }}
            className='bg-neutral-800 px-4 py-3 flex flex-row items-center justify-between'
          >
            <Text className='flex shrink'>{renderItemLabel(item)}</Text>
            <Ionicons
              name={selected ? "radio-button-on" : "radio-button-off"}
              size={24}
              color='white'
            />
          </TouchableOpacity>
        );
      }}
    />
  );
};
