import { BottomSheetFlatList } from "@gorhom/bottom-sheet";
import isEqual from "lodash/isEqual";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/common/Input";
import { useSheetContentPadding } from "@/components/common/SheetContent";
import { MenuRow, MenuTitle } from "@/components/menu/MenuSheet";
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

// GlobalModal keeps its content as a static snapshot, so the selection lives here and goes back
// through `set`. The sheet measures the scrollable's content, not the view tree, so the title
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
          <MenuTitle>{title}</MenuTitle>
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
      renderItem={({ item }) => (
        <MenuRow
          label={renderItemLabel(item)}
          selected={values.some((v) => isEqual(v, item))}
          multiple={multiple}
          onPress={() => select(item)}
        />
      )}
    />
  );
};
